use std::ffi::c_void;
use std::mem::{size_of, size_of_val};
use std::path::{Path, PathBuf};
use std::ptr::{self, copy_nonoverlapping};
use std::sync::atomic::{AtomicU32, Ordering};

/// Normaliza una ruta de Windows eliminando prefijos verbatim `\\?\` para máxima compatibilidad con CF_HDROP.
pub fn normalize_win_drop_path(path: &Path) -> String {
    let raw = path.to_string_lossy().to_string();
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        raw
    }
}

#[cfg(target_os = "windows")]
mod win_ole {
    use super::*;

    type HResult = i32;
    const S_OK: HResult = 0;
    const S_FALSE: HResult = 1;
    const E_NOINTERFACE: HResult = 0x80004002u32 as i32;
    const E_POINTER: HResult = 0x80004003u32 as i32;
    const E_NOTIMPL: HResult = 0x80004001u32 as i32;
    const E_OUTOFMEMORY: HResult = 0x8007000Eu32 as i32;
    const E_INVALIDARG: HResult = 0x80070057u32 as i32;
    const DV_E_FORMATETC: HResult = 0x80040064u32 as i32;
    const DRAGDROP_S_DROP: HResult = 0x00040100u32 as i32;
    const DRAGDROP_S_CANCEL: HResult = 0x00040101u32 as i32;
    const DRAGDROP_S_USEDEFAULTCURSORS: HResult = 0x00040102u32 as i32;
    const OLE_E_ADVISENOTSUPPORTED: HResult = 0x80040003u32 as i32;

    const CF_HDROP: u16 = 15;
    const DVASPECT_CONTENT: u32 = 1;
    const TYMED_HGLOBAL: u32 = 1;
    const DATADIR_GET: u32 = 1;
    const MK_LBUTTON: u32 = 0x0001;
    const GMEM_MOVEABLE: u32 = 0x0002;
    const GMEM_ZEROINIT: u32 = 0x0040;
    const DROPEFFECT_COPY: u32 = 1;
    const DROPEFFECT_LINK: u32 = 4;

    #[repr(C)]
    #[derive(Clone, Copy, PartialEq, Eq)]
    pub struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    const IID_IUNKNOWN: Guid = Guid {
        data1: 0x00000000,
        data2: 0x0000,
        data3: 0x0000,
        data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
    };
    const IID_IDATAOBJECT: Guid = Guid {
        data1: 0x0000010E,
        data2: 0x0000,
        data3: 0x0000,
        data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
    };
    const IID_IDROPSOURCE: Guid = Guid {
        data1: 0x00000121,
        data2: 0x0000,
        data3: 0x0000,
        data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
    };
    const IID_IENUMFORMATETC: Guid = Guid {
        data1: 0x00000103,
        data2: 0x0000,
        data3: 0x0000,
        data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
    };

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct FormatEtc {
        pub cf_format: u16,
        pub ptd: *mut c_void,
        pub dw_aspect: u32,
        pub lindex: i32,
        pub tymed: u32,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct StgMedium {
        pub tymed: u32,
        pub h_global: *mut c_void,
        pub p_unk_for_release: *mut c_void,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct Point {
        pub x: i32,
        pub y: i32,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct DropFiles {
        pub p_files: u32,
        pub pt: Point,
        pub f_nc: i32,
        pub f_wide: i32,
    }

    #[link(name = "ole32")]
    extern "system" {
        fn OleInitialize(pv_reserved: *mut c_void) -> HResult;
        fn OleUninitialize();
        fn DoDragDrop(
            p_data_obj: *mut c_void,
            p_drop_source: *mut c_void,
            dw_ok_effects: u32,
            pdw_effect: *mut u32,
        ) -> HResult;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalAlloc(u_flags: u32, dw_bytes: usize) -> *mut c_void;
        fn GlobalLock(h_mem: *mut c_void) -> *mut c_void;
        fn GlobalUnlock(h_mem: *mut c_void) -> i32;
        fn GlobalFree(h_mem: *mut c_void) -> *mut c_void;
    }

    #[link(name = "user32")]
    extern "system" {
        fn ReleaseCapture() -> i32;
    }

    #[repr(C)]
    struct EnumFormatEtcVtable {
        query_interface: unsafe extern "system" fn(*mut c_void, *const Guid, *mut *mut c_void) -> HResult,
        add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
        release: unsafe extern "system" fn(*mut c_void) -> u32,
        next: unsafe extern "system" fn(*mut c_void, u32, *mut FormatEtc, *mut u32) -> HResult,
        skip: unsafe extern "system" fn(*mut c_void, u32) -> HResult,
        reset: unsafe extern "system" fn(*mut c_void) -> HResult,
        clone: unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> HResult,
    }

    #[repr(C)]
    struct EnumFormatEtcObj {
        vtable: *const EnumFormatEtcVtable,
        ref_count: AtomicU32,
        index: AtomicU32,
    }

    static ENUM_FORMAT_ETC_VTABLE: EnumFormatEtcVtable = EnumFormatEtcVtable {
        query_interface: enum_query_interface,
        add_ref: enum_add_ref,
        release: enum_release,
        next: enum_next,
        skip: enum_skip,
        reset: enum_reset,
        clone: enum_clone,
    };

    fn make_hdrop_format() -> FormatEtc {
        FormatEtc {
            cf_format: CF_HDROP,
            ptd: ptr::null_mut(),
            dw_aspect: DVASPECT_CONTENT,
            lindex: -1,
            tymed: TYMED_HGLOBAL,
        }
    }

    unsafe extern "system" fn enum_query_interface(
        this: *mut c_void,
        riid: *const Guid,
        ppv: *mut *mut c_void,
    ) -> HResult {
        if ppv.is_null() {
            return E_POINTER;
        }
        *ppv = ptr::null_mut();
        if riid.is_null() {
            return E_INVALIDARG;
        }
        let id = *riid;
        if id == IID_IUNKNOWN || id == IID_IENUMFORMATETC {
            *ppv = this;
            enum_add_ref(this);
            S_OK
        } else {
            E_NOINTERFACE
        }
    }

    unsafe extern "system" fn enum_add_ref(this: *mut c_void) -> u32 {
        let obj = &*(this as *mut EnumFormatEtcObj);
        obj.ref_count.fetch_add(1, Ordering::Relaxed) + 1
    }

    unsafe extern "system" fn enum_release(this: *mut c_void) -> u32 {
        let obj = &*(this as *mut EnumFormatEtcObj);
        let prev = obj.ref_count.fetch_sub(1, Ordering::Release);
        if prev == 1 {
            std::sync::atomic::fence(Ordering::Acquire);
            drop(Box::from_raw(this as *mut EnumFormatEtcObj));
        }
        prev.saturating_sub(1)
    }

    unsafe extern "system" fn enum_next(
        this: *mut c_void,
        celt: u32,
        rgelt: *mut FormatEtc,
        pcelt_fetched: *mut u32,
    ) -> HResult {
        if rgelt.is_null() {
            return E_POINTER;
        }
        if !pcelt_fetched.is_null() {
            *pcelt_fetched = 0;
        }
        if celt == 0 {
            return S_OK;
        }
        let obj = &*(this as *mut EnumFormatEtcObj);
        let idx = obj.index.load(Ordering::Relaxed);
        if idx == 0 {
            obj.index.store(1, Ordering::Relaxed);
            *rgelt = make_hdrop_format();
            if !pcelt_fetched.is_null() {
                *pcelt_fetched = 1;
            }
            if celt == 1 { S_OK } else { S_FALSE }
        } else {
            S_FALSE
        }
    }

    unsafe extern "system" fn enum_skip(this: *mut c_void, celt: u32) -> HResult {
        let obj = &*(this as *mut EnumFormatEtcObj);
        let idx = obj.index.load(Ordering::Relaxed);
        if idx == 0 && celt == 1 {
            obj.index.store(1, Ordering::Relaxed);
            S_OK
        } else if idx == 0 && celt == 0 {
            S_OK
        } else {
            obj.index.store(1, Ordering::Relaxed);
            S_FALSE
        }
    }

    unsafe extern "system" fn enum_reset(this: *mut c_void) -> HResult {
        let obj = &*(this as *mut EnumFormatEtcObj);
        obj.index.store(0, Ordering::Relaxed);
        S_OK
    }

    unsafe extern "system" fn enum_clone(this: *mut c_void, ppenum: *mut *mut c_void) -> HResult {
        if ppenum.is_null() {
            return E_POINTER;
        }
        let obj = &*(this as *mut EnumFormatEtcObj);
        let cloned = Box::new(EnumFormatEtcObj {
            vtable: &ENUM_FORMAT_ETC_VTABLE,
            ref_count: AtomicU32::new(1),
            index: AtomicU32::new(obj.index.load(Ordering::Relaxed)),
        });
        *ppenum = Box::into_raw(cloned) as *mut c_void;
        S_OK
    }

    #[repr(C)]
    struct DropSourceVtable {
        query_interface: unsafe extern "system" fn(*mut c_void, *const Guid, *mut *mut c_void) -> HResult,
        add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
        release: unsafe extern "system" fn(*mut c_void) -> u32,
        query_continue_drag: unsafe extern "system" fn(*mut c_void, i32, u32) -> HResult,
        give_feedback: unsafe extern "system" fn(*mut c_void, u32) -> HResult,
    }

    #[repr(C)]
    struct DropSourceObj {
        vtable: *const DropSourceVtable,
        ref_count: AtomicU32,
    }

    static DROP_SOURCE_VTABLE: DropSourceVtable = DropSourceVtable {
        query_interface: ds_query_interface,
        add_ref: ds_add_ref,
        release: ds_release,
        query_continue_drag: ds_query_continue_drag,
        give_feedback: ds_give_feedback,
    };

    unsafe extern "system" fn ds_query_interface(
        this: *mut c_void,
        riid: *const Guid,
        ppv: *mut *mut c_void,
    ) -> HResult {
        if ppv.is_null() {
            return E_POINTER;
        }
        *ppv = ptr::null_mut();
        if riid.is_null() {
            return E_INVALIDARG;
        }
        let id = *riid;
        if id == IID_IUNKNOWN || id == IID_IDROPSOURCE {
            *ppv = this;
            ds_add_ref(this);
            S_OK
        } else {
            E_NOINTERFACE
        }
    }

    unsafe extern "system" fn ds_add_ref(this: *mut c_void) -> u32 {
        let obj = &*(this as *mut DropSourceObj);
        obj.ref_count.fetch_add(1, Ordering::Relaxed) + 1
    }

    unsafe extern "system" fn ds_release(this: *mut c_void) -> u32 {
        let obj = &*(this as *mut DropSourceObj);
        let prev = obj.ref_count.fetch_sub(1, Ordering::Release);
        if prev == 1 {
            std::sync::atomic::fence(Ordering::Acquire);
            drop(Box::from_raw(this as *mut DropSourceObj));
        }
        prev.saturating_sub(1)
    }

    unsafe extern "system" fn ds_query_continue_drag(
        _this: *mut c_void,
        f_escape_pressed: i32,
        grf_key_state: u32,
    ) -> HResult {
        if f_escape_pressed != 0 {
            return DRAGDROP_S_CANCEL;
        }
        if (grf_key_state & MK_LBUTTON) == 0 {
            return DRAGDROP_S_DROP;
        }
        S_OK
    }

    unsafe extern "system" fn ds_give_feedback(_this: *mut c_void, _dw_effect: u32) -> HResult {
        DRAGDROP_S_USEDEFAULTCURSORS
    }

    #[repr(C)]
    struct DataObjectVtable {
        query_interface: unsafe extern "system" fn(*mut c_void, *const Guid, *mut *mut c_void) -> HResult,
        add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
        release: unsafe extern "system" fn(*mut c_void) -> u32,
        get_data: unsafe extern "system" fn(*mut c_void, *const FormatEtc, *mut StgMedium) -> HResult,
        get_data_here: unsafe extern "system" fn(*mut c_void, *const FormatEtc, *mut StgMedium) -> HResult,
        query_get_data: unsafe extern "system" fn(*mut c_void, *const FormatEtc) -> HResult,
        get_canonical_format_etc: unsafe extern "system" fn(*mut c_void, *const FormatEtc, *mut FormatEtc) -> HResult,
        set_data: unsafe extern "system" fn(*mut c_void, *const FormatEtc, *const StgMedium, i32) -> HResult,
        enum_format_etc: unsafe extern "system" fn(*mut c_void, u32, *mut *mut c_void) -> HResult,
        d_advise: unsafe extern "system" fn(*mut c_void, *const FormatEtc, u32, *mut c_void, *mut u32) -> HResult,
        d_unadvise: unsafe extern "system" fn(*mut c_void, u32) -> HResult,
        enum_d_advise: unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> HResult,
    }

    #[repr(C)]
    struct DataObjectObj {
        vtable: *const DataObjectVtable,
        ref_count: AtomicU32,
        wide_path: Vec<u16>, // Path UTF-16 terminado en doble nulo (\0\0)
    }

    static DATA_OBJECT_VTABLE: DataObjectVtable = DataObjectVtable {
        query_interface: do_query_interface,
        add_ref: do_add_ref,
        release: do_release,
        get_data: do_get_data,
        get_data_here: do_get_data_here,
        query_get_data: do_query_get_data,
        get_canonical_format_etc: do_get_canonical,
        set_data: do_set_data,
        enum_format_etc: do_enum_format_etc,
        d_advise: do_d_advise,
        d_unadvise: do_d_unadvise,
        enum_d_advise: do_enum_d_advise,
    };

    fn is_supported_format(fmt: &FormatEtc) -> bool {
        fmt.cf_format == CF_HDROP
            && (fmt.dw_aspect == DVASPECT_CONTENT || fmt.dw_aspect == 0)
            && fmt.lindex == -1
            && (fmt.tymed & TYMED_HGLOBAL) != 0
    }

    unsafe fn alloc_hdrop(wide_path: &[u16]) -> *mut c_void {
        let header_size = size_of::<DropFiles>();
        let path_bytes = size_of_val(wide_path);
        let total = header_size + path_bytes;

        let h_global = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, total);
        if h_global.is_null() {
            return ptr::null_mut();
        }
        let ptr = GlobalLock(h_global) as *mut u8;
        if ptr.is_null() {
            GlobalFree(h_global);
            return ptr::null_mut();
        }

        let header = DropFiles {
            p_files: header_size as u32,
            pt: Point { x: 0, y: 0 },
            f_nc: 0,
            f_wide: 1,
        };
        copy_nonoverlapping(&header as *const DropFiles as *const u8, ptr, header_size);
        copy_nonoverlapping(wide_path.as_ptr() as *const u8, ptr.add(header_size), path_bytes);

        GlobalUnlock(h_global);
        h_global
    }

    unsafe extern "system" fn do_query_interface(
        this: *mut c_void,
        riid: *const Guid,
        ppv: *mut *mut c_void,
    ) -> HResult {
        if ppv.is_null() {
            return E_POINTER;
        }
        *ppv = ptr::null_mut();
        if riid.is_null() {
            return E_INVALIDARG;
        }
        let id = *riid;
        if id == IID_IUNKNOWN || id == IID_IDATAOBJECT {
            *ppv = this;
            do_add_ref(this);
            S_OK
        } else {
            E_NOINTERFACE
        }
    }

    unsafe extern "system" fn do_add_ref(this: *mut c_void) -> u32 {
        let obj = &*(this as *mut DataObjectObj);
        obj.ref_count.fetch_add(1, Ordering::Relaxed) + 1
    }

    unsafe extern "system" fn do_release(this: *mut c_void) -> u32 {
        let obj = &*(this as *mut DataObjectObj);
        let prev = obj.ref_count.fetch_sub(1, Ordering::Release);
        if prev == 1 {
            std::sync::atomic::fence(Ordering::Acquire);
            drop(Box::from_raw(this as *mut DataObjectObj));
        }
        prev.saturating_sub(1)
    }

    unsafe extern "system" fn do_get_data(
        this: *mut c_void,
        p_format_etc_in: *const FormatEtc,
        p_medium: *mut StgMedium,
    ) -> HResult {
        if p_format_etc_in.is_null() || p_medium.is_null() {
            return E_INVALIDARG;
        }
        if !is_supported_format(&*p_format_etc_in) {
            return DV_E_FORMATETC;
        }
        let obj = &*(this as *mut DataObjectObj);
        let h_global = alloc_hdrop(&obj.wide_path);
        if h_global.is_null() {
            return E_OUTOFMEMORY;
        }
        *p_medium = StgMedium {
            tymed: TYMED_HGLOBAL,
            h_global,
            p_unk_for_release: ptr::null_mut(),
        };
        S_OK
    }

    unsafe extern "system" fn do_get_data_here(
        _this: *mut c_void,
        _p_format_etc: *const FormatEtc,
        _p_medium: *mut StgMedium,
    ) -> HResult {
        E_NOTIMPL
    }

    unsafe extern "system" fn do_query_get_data(
        _this: *mut c_void,
        p_format_etc: *const FormatEtc,
    ) -> HResult {
        if p_format_etc.is_null() {
            return E_INVALIDARG;
        }
        if is_supported_format(&*p_format_etc) {
            S_OK
        } else {
            DV_E_FORMATETC
        }
    }

    unsafe extern "system" fn do_get_canonical(
        _this: *mut c_void,
        p_in: *const FormatEtc,
        p_out: *mut FormatEtc,
    ) -> HResult {
        if p_in.is_null() || p_out.is_null() {
            return E_INVALIDARG;
        }
        *p_out = *p_in;
        (*p_out).ptd = ptr::null_mut();
        S_OK
    }

    unsafe extern "system" fn do_set_data(
        _this: *mut c_void,
        _p_fmt: *const FormatEtc,
        _p_med: *const StgMedium,
        _f_release: i32,
    ) -> HResult {
        E_NOTIMPL
    }

    unsafe extern "system" fn do_enum_format_etc(
        _this: *mut c_void,
        dw_direction: u32,
        pp_enum: *mut *mut c_void,
    ) -> HResult {
        if pp_enum.is_null() {
            return E_POINTER;
        }
        *pp_enum = ptr::null_mut();
        if dw_direction != DATADIR_GET {
            return E_NOTIMPL;
        }
        let enum_obj = Box::new(EnumFormatEtcObj {
            vtable: &ENUM_FORMAT_ETC_VTABLE,
            ref_count: AtomicU32::new(1),
            index: AtomicU32::new(0),
        });
        *pp_enum = Box::into_raw(enum_obj) as *mut c_void;
        S_OK
    }

    unsafe extern "system" fn do_d_advise(
        _this: *mut c_void,
        _p_fmt: *const FormatEtc,
        _advf: u32,
        _p_sink: *mut c_void,
        _pdw_conn: *mut u32,
    ) -> HResult {
        OLE_E_ADVISENOTSUPPORTED
    }

    unsafe extern "system" fn do_d_unadvise(_this: *mut c_void, _dw_conn: u32) -> HResult {
        OLE_E_ADVISENOTSUPPORTED
    }

    unsafe extern "system" fn do_enum_d_advise(
        _this: *mut c_void,
        pp_enum: *mut *mut c_void,
    ) -> HResult {
        if !pp_enum.is_null() {
            *pp_enum = ptr::null_mut();
        }
        OLE_E_ADVISENOTSUPPORTED
    }

    pub fn build_wide_double_null_path(path: &Path) -> Vec<u16> {
        use std::os::windows::ffi::OsStrExt;
        let normalized = normalize_win_drop_path(path);
        let mut wide: Vec<u16> = std::ffi::OsStr::new(&normalized).encode_wide().collect();
        wide.push(0);
        wide.push(0);
        wide
    }

    pub fn create_data_object(path: &Path) -> *mut c_void {
        let obj = Box::new(DataObjectObj {
            vtable: &DATA_OBJECT_VTABLE,
            ref_count: AtomicU32::new(1),
            wide_path: build_wide_double_null_path(path),
        });
        Box::into_raw(obj) as *mut c_void
    }

    /// Ejecuta una operación nativa OLE `DoDragDrop` con `CF_HDROP` en el hilo STA principal.
    /// Devuelve `true` si el usuario soltó el archivo sobre un destino válido.
    pub fn run_native_file_drag(path: &Path) -> Result<bool, String> {
        let data_obj = create_data_object(path);
        let drop_source = Box::into_raw(Box::new(DropSourceObj {
            vtable: &DROP_SOURCE_VTABLE,
            ref_count: AtomicU32::new(1),
        })) as *mut c_void;

        unsafe {
            let init_hr = OleInitialize(ptr::null_mut());
            // Liberar cualquier captura previa del renderer antes del bucle modal OLE
            let _ = ReleaseCapture();

            let mut effect: u32 = 0;
            let drag_hr = DoDragDrop(
                data_obj,
                drop_source,
                DROPEFFECT_COPY | DROPEFFECT_LINK,
                &mut effect,
            );

            // Liberar referencias locales sin importar el resultado del arrastre
            let do_vtbl = &*(*(data_obj as *const *const DataObjectVtable));
            (do_vtbl.release)(data_obj);
            let ds_vtbl = &*(*(drop_source as *const *const DropSourceVtable));
            (ds_vtbl.release)(drop_source);

            if init_hr == S_OK || init_hr == S_FALSE {
                OleUninitialize();
            }

            if drag_hr == DRAGDROP_S_DROP {
                Ok(true)
            } else if drag_hr == DRAGDROP_S_CANCEL {
                Ok(false)
            } else if drag_hr < 0 {
                Err(format!("DoDragDrop devolvió HRESULT 0x{:08X}", drag_hr as u32))
            } else {
                Ok(false)
            }
        }
    }

    #[cfg(test)]
    pub mod test_helpers {
        use super::*;
        use std::mem::offset_of;

        #[link(name = "ole32")]
        extern "system" {
            fn ReleaseStgMedium(p_medium: *mut StgMedium);
        }

        #[link(name = "shell32")]
        extern "system" {
            fn DragQueryFileW(
                h_drop: *mut c_void,
                i_file: u32,
                lpsz_file: *mut u16,
                cch: u32,
            ) -> u32;
        }

        pub fn verify_data_object_roundtrip(path: &Path) -> String {
            assert_eq!(size_of::<FormatEtc>(), 32);
            assert_eq!(offset_of!(FormatEtc, ptd), 8);
            assert_eq!(size_of::<StgMedium>(), 24);
            assert_eq!(size_of::<DropFiles>(), 20);

            unsafe {
                let data_obj = create_data_object(path);
                let vtbl = &*(*(data_obj as *const *const DataObjectVtable));

                let fmt = make_hdrop_format();
                assert_eq!((vtbl.query_get_data)(data_obj, &fmt), S_OK);

                let mut enum_ptr: *mut c_void = ptr::null_mut();
                assert_eq!((vtbl.enum_format_etc)(data_obj, DATADIR_GET, &mut enum_ptr), S_OK);
                assert!(!enum_ptr.is_null());
                let evtbl = &*(*(enum_ptr as *const *const EnumFormatEtcVtable));
                let mut fetched_fmt = FormatEtc {
                    cf_format: 0,
                    ptd: ptr::null_mut(),
                    dw_aspect: 0,
                    lindex: 0,
                    tymed: 0,
                };
                let mut fetched_cnt = 0u32;
                assert_eq!((evtbl.next)(enum_ptr, 1, &mut fetched_fmt, &mut fetched_cnt), S_OK);
                assert_eq!(fetched_cnt, 1);
                assert_eq!(fetched_fmt.cf_format, CF_HDROP);
                (evtbl.release)(enum_ptr);

                let mut medium = StgMedium {
                    tymed: 0,
                    h_global: ptr::null_mut(),
                    p_unk_for_release: ptr::null_mut(),
                };
                assert_eq!((vtbl.get_data)(data_obj, &fmt, &mut medium), S_OK);
                assert_eq!(medium.tymed, TYMED_HGLOBAL);
                assert!(!medium.h_global.is_null());

                let count = DragQueryFileW(medium.h_global, 0xFFFFFFFF, ptr::null_mut(), 0);
                assert_eq!(count, 1);

                let len = DragQueryFileW(medium.h_global, 0, ptr::null_mut(), 0) as usize;
                let mut buf = vec![0u16; len + 1];
                DragQueryFileW(medium.h_global, 0, buf.as_mut_ptr(), (len + 1) as u32);
                let decoded = String::from_utf16_lossy(&buf[..len]);

                ReleaseStgMedium(&mut medium);
                (vtbl.release)(data_obj);
                decoded
            }
        }
    }
}

pub fn perform_os_file_drag(path: &Path) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        win_ole::run_native_file_drag(path)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Ok(false)
    }
}

pub fn canonical_drag_path(path: &Path) -> PathBuf {
    let clean = normalize_win_drop_path(path);
    PathBuf::from(clean)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_verbatim_windows_paths() {
        assert_eq!(
            normalize_win_drop_path(Path::new(r"\\?\D:\Descargas\Video 4K.mp4")),
            r"D:\Descargas\Video 4K.mp4"
        );
        assert_eq!(
            normalize_win_drop_path(Path::new(r"\\?\UNC\servidor\carpeta\clip.gif")),
            r"\\servidor\carpeta\clip.gif"
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn test_ole_cf_hdrop_roundtrip_with_shell32() {
        let sample = Path::new(r"\\?\D:\22-11 Noviembre Nicole\YTDownloader\MediaDownloaderUltra-Portable\video_demo.mp4");
        let decoded = win_ole::test_helpers::verify_data_object_roundtrip(sample);
        assert_eq!(
            decoded,
            r"D:\22-11 Noviembre Nicole\YTDownloader\MediaDownloaderUltra-Portable\video_demo.mp4"
        );
    }
}
