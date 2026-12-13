use std::collections::BTreeSet;
use regex::Regex;
use crate::models::QualityOption;

pub fn format_duration(seconds: f64) -> String {
    if !seconds.is_finite() || seconds <= 0.0 {
        return "0:00".to_string();
    }
    let total = seconds as u64;
    let hrs = total / 3600;
    let mins = (total % 3600) / 60;
    let secs = total % 60;
    if hrs > 0 {
        format!("{hrs}:{mins:02}:{secs:02}")
    } else {
        format!("{mins}:{secs:02}")
    }
}

pub fn sanitize_filename(name: &str, fallback: &str, max_len: usize) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if c == '\r' || c == '\n' || c == '\t' { ' ' } else { c })
        .filter(|&c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') && (c as u32) >= 32)
        .collect();

    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut trimmed: String = collapsed.chars().take(max_len).collect();
    trimmed = trimmed.trim().to_string();

    if trimmed.is_empty() {
        return fallback.to_string();
    }

    let upper = trimmed.to_uppercase();
    let is_reserved = matches!(
        upper.as_str(),
        "CON" | "PRN" | "AUX" | "NUL"
            | "COM1" | "COM2" | "COM3" | "COM4" | "COM5" | "COM6" | "COM7" | "COM8" | "COM9"
            | "LPT1" | "LPT2" | "LPT3" | "LPT4" | "LPT5" | "LPT6" | "LPT7" | "LPT8" | "LPT9"
    );
    if is_reserved {
        format!("_{trimmed}")
    } else {
        trimmed
    }
}

pub fn decode_html_entities(input: &str) -> String {
    let mut curr = input.to_string();
    let dec_re = Regex::new(r"&#(\d+);").unwrap();
    let hex_re = Regex::new(r"&#x([0-9a-fA-F]+);").unwrap();

    for _ in 0..4 {
        let prev = curr.clone();
        curr = curr.replace("&amp;", "&");
        curr = dec_re
            .replace_all(&curr, |caps: &regex::Captures| {
                caps[1]
                    .parse::<u32>()
                    .ok()
                    .and_then(char::from_u32)
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| caps[0].to_string())
            })
            .to_string();
        curr = hex_re
            .replace_all(&curr, |caps: &regex::Captures| {
                u32::from_str_radix(&caps[1], 16)
                    .ok()
                    .and_then(char::from_u32)
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| caps[0].to_string())
            })
            .to_string();
        curr = curr
            .replace("&quot;", "\"")
            .replace("&apos;", "'")
            .replace("&#39;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&nbsp;", " ")
            .replace("&bull;", "•")
            .replace("&middot;", "·")
            .replace("&ntilde;", "ñ")
            .replace("&Ntilde;", "Ñ")
            .replace("&aacute;", "á")
            .replace("&eacute;", "é")
            .replace("&iacute;", "í")
            .replace("&oacute;", "ó")
            .replace("&uacute;", "ú");
        if curr == prev {
            break;
        }
    }
    curr.trim().to_string()
}

pub fn short_resolution_tag(h: u32) -> String {
    if h >= 4320 {
        format!("8K · {h}p")
    } else if h >= 2160 {
        format!("4K · {h}p")
    } else if h >= 1440 {
        format!("2K · {h}p")
    } else if h >= 1080 {
        format!("Full HD · {h}p")
    } else if h >= 720 {
        format!("HD · {h}p")
    } else {
        format!("{h}p")
    }
}

pub fn format_resolution_label(h: u32) -> (String, &'static str) {
    if h >= 4320 {
        (format!("8K Ultra HD ({h}p)"), "8K UHD")
    } else if h >= 2160 {
        (format!("4K Ultra HD ({h}p)"), "4K UHD")
    } else if h >= 1440 {
        (format!("2K Quad HD ({h}p)"), "2K QHD")
    } else if h >= 1080 {
        (format!("{h}p (Full HD)"), "FULL HD")
    } else if h >= 720 {
        (format!("{h}p (HD)"), "HD")
    } else if h >= 480 {
        (format!("{h}p (SD)"), "SD")
    } else {
        (format!("{h}p"), "SD")
    }
}

pub fn build_quality_tiers(heights: &[u32], fallback_max: u32) -> (Vec<QualityOption>, u32) {
    let set: BTreeSet<u32> = heights.iter().copied().filter(|&h| h >= 144).collect();

    if set.is_empty() {
        let mut qualities = vec![QualityOption {
            value: "best".to_string(),
            label: "Máxima Calidad Real (Auto hasta 4K/8K)".to_string(),
            height: Some(fallback_max),
            desc: Some("Descarga la máxima resolución nativa disponible".to_string()),
            badge: Some("ORIGINAL".to_string()),
            is_native: Some(true),
        }];
        for &h in &[1080u32, 720, 480] {
            let (label, badge) = format_resolution_label(h);
            qualities.push(QualityOption {
                value: h.to_string(),
                label,
                height: Some(h),
                desc: None,
                badge: Some(badge.to_string()),
                is_native: Some(false),
            });
        }
        return (qualities, fallback_max);
    }

    let max_height = *set.iter().next_back().unwrap();
    let top_tag = short_resolution_tag(max_height);

    let mut qualities = vec![QualityOption {
        value: "best".to_string(),
        label: format!("Máxima Calidad ({top_tag})"),
        height: Some(max_height),
        desc: Some("Bitrate original sin comprimir".to_string()),
        badge: Some("ORIGINAL".to_string()),
        is_native: Some(true),
    }];

    // Listar solo las resoluciones reales detectadas debajo del tope (evita duplicar la máxima)
    for &h in set.iter().rev() {
        if h == max_height {
            continue;
        }
        let (label, badge) = format_resolution_label(h);
        qualities.push(QualityOption {
            value: h.to_string(),
            label,
            height: Some(h),
            desc: None,
            badge: Some(format!("{badge} NATIVO")),
            is_native: Some(true),
        });
    }

    (qualities, max_height)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_format_duration() {
        assert_eq!(format_duration(0.0), "0:00");
        assert_eq!(format_duration(65.0), "1:05");
        assert_eq!(format_duration(3661.0), "1:01:01");
    }

    #[test]
    fn test_sanitize_filename() {
        assert_eq!(sanitize_filename("A/B:C*D?E<F>G|H", "fb", 100), "ABCDEFGH");
        assert_eq!(sanitize_filename("CON", "fb", 100), "_CON");
        assert_eq!(sanitize_filename("   ", "fallback", 100), "fallback");
    }

    #[test]
    fn test_decode_html_entities() {
        assert_eq!(
            decode_html_entities("&amp;#064;usuario &quot;Hola&quot; &ntilde;"),
            "@usuario \"Hola\" ñ"
        );
    }

    #[test]
    fn test_build_quality_tiers_8k_and_no_duplicate_top() {
        let (q8k, max8k) = build_quality_tiers(&[4320, 2160, 1440, 1080, 720], 1080);
        assert_eq!(max8k, 4320);
        assert_eq!(q8k[0].value, "best");
        assert_eq!(q8k[0].label, "Máxima Calidad (8K · 4320p)");
        assert_eq!(q8k[1].value, "2160");
        assert_eq!(q8k[1].label, "4K Ultra HD (2160p)");
        assert!(!q8k.iter().skip(1).any(|o| o.value == "4320"));

        let (q2k, max2k) = build_quality_tiers(&[1440, 720, 360], 720);
        assert_eq!(max2k, 1440);
        assert_eq!(q2k[0].label, "Máxima Calidad (2K · 1440p)");
        assert_eq!(q2k.len(), 3); // best (1440), 720, 360 — sin duplicar 1440 ni inventar 1080/480/240
    }
}
