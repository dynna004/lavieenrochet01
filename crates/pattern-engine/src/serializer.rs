//! Serializer kanonis Rust: mengubah `&PatternDocument` -> `String` deterministik.
//!
//! Konsep Rust yang dipelajari di file ini:
//! - Borrowing (`&PatternDocument`, `&[PatternNode]`): membaca struktur pola tanpa menyalin data.
//! - Exhaustive `match`: compiler Rust memaksa kita menangani setiap varian `PatternNode`.

use crate::types::{PatternDocument, PatternNode, StitchKind};

fn format_stitch_kind(kind: &StitchKind) -> &'static str {
    match kind {
        StitchKind::SC => "SC",
        StitchKind::HDC => "HDC",
        StitchKind::DC => "DC",
        StitchKind::SlSt => "SL ST",
    }
}

fn is_simple_single_repeat_target(node: &PatternNode) -> bool {
    match node {
        PatternNode::Increase { stitch, count, .. }
        | PatternNode::Decrease { stitch, count, .. } => {
            *count == 1 && *stitch == StitchKind::SC
        }
        PatternNode::Stitch { count, .. } | PatternNode::Chain { count, .. } => *count == 1,
        _ => false,
    }
}

fn serialize_inline_node(node: &PatternNode) -> String {
    match node {
        PatternNode::MagicRing { .. } => "MR".to_string(),
        PatternNode::Stitch { kind, count, .. } => {
            let label = format_stitch_kind(kind);
            if *count == 1 {
                label.to_string()
            } else {
                format!("{count} {label}")
            }
        }
        PatternNode::Increase { stitch, count, .. } => {
            let suffix = if *stitch == StitchKind::SC {
                "INC".to_string()
            } else {
                format!("{} INC", format_stitch_kind(stitch))
            };
            if *count == 1 {
                suffix
            } else {
                format!("{count} {suffix}")
            }
        }
        PatternNode::Decrease { stitch, count, .. } => {
            let suffix = if *stitch == StitchKind::SC {
                "DEC".to_string()
            } else {
                format!("{} DEC", format_stitch_kind(stitch))
            };
            if *count == 1 {
                suffix
            } else {
                format!("{count} {suffix}")
            }
        }
        PatternNode::Chain { count, .. } => {
            if *count == 1 {
                "CH".to_string()
            } else {
                format!("{count} CH")
            }
        }
        PatternNode::Repeat {
            times, children, ..
        } => {
            if children.len() == 1 && is_simple_single_repeat_target(&children[0]) {
                format!("{} x{times}", serialize_inline_node(&children[0]))
            } else {
                format!("({}) x{times}", serialize_sequence(children))
            }
        }
        PatternNode::Join { method, .. } => format!("JOIN {method}"),
        PatternNode::Note { text, .. } => format!("# {text}"),
        PatternNode::Round { .. } | PatternNode::Row { .. } => serialize_top_level_node(node),
    }
}

fn serialize_sequence(nodes: &[PatternNode]) -> String {
    if nodes.is_empty() {
        return String::new();
    }

    let mut output = String::new();
    for (idx, current) in nodes.iter().enumerate() {
        let rendered = serialize_inline_node(current);
        if idx == 0 {
            output.push_str(&rendered);
            continue;
        }

        // Setelah Magic Ring ("MR"), pemisahnya spasi ("MR 6 SC"), selain itu koma (", ")
        let separator = if matches!(nodes[idx - 1], PatternNode::MagicRing { .. }) {
            " "
        } else {
            ", "
        };
        output.push_str(separator);
        output.push_str(&rendered);
    }

    output
}

fn serialize_top_level_node(node: &PatternNode) -> String {
    match node {
        PatternNode::Round {
            number,
            children,
            declared_count,
            ..
        }
        | PatternNode::Row {
            number,
            children,
            declared_count,
            ..
        } => {
            let prefix = match node {
                PatternNode::Round { .. } => format!("Round {number}:"),
                _ => format!("Row {number}:"),
            };
            let body = serialize_sequence(children);
            let count_suffix = match declared_count {
                Some(count) => format!(" ({count})"),
                None => String::new(),
            };

            if body.is_empty() {
                format!("{prefix}{count_suffix}")
            } else {
                format!("{prefix} {body}{count_suffix}")
            }
        }
        PatternNode::Note { text, .. } => format!("# {text}"),
        _ => serialize_inline_node(node),
    }
}

/// Mengubah seluruh `PatternDocument` menjadi teks pola kanonis multi-baris.
pub fn serialize_pattern(document: &PatternDocument) -> String {
    document
        .instructions
        .iter()
        .map(serialize_top_level_node)
        .collect::<Vec<String>>()
        .join("\n")
}

