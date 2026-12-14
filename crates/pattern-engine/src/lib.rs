//! Titik masuk utama crate `amigurumi-pattern-engine` dan batas WebAssembly (`wasm-bindgen`).
//!
//! Konsep Rust yang dipelajari di file ini:
//! - Atribut `#[wasm_bindgen]` untuk mengekspor fungsi Rust agar dapat dipanggil dari JavaScript/TypeScript.
//! - Pertukaran data JSON yang aman: error deserialisasi tidak memicu `panic!` di WASM,
//!   melainkan dikembalikan sebagai JSON error terstruktur agar UI tetap stabil.
//! - Modul `#[cfg(test)] mod tests` yang dijalankan dengan `cargo test`.

pub mod parser;
pub mod serializer;
pub mod types;
pub mod validator;

use wasm_bindgen::prelude::*;

use crate::parser::parse_pattern_text;
use crate::serializer::serialize_pattern;
use crate::types::{
    DiagnosticSeverity, ParseResult, PatternDiagnostic, PatternDocument, PatternValidationResult,
    CONTRACT_VERSION,
};
use crate::validator::validate_pattern_document;

/// Mengembalikan versi kontrak antarmuka (harus cocok dengan `PATTERN_ENGINE_CONTRACT_VERSION` di TS).
#[wasm_bindgen]
pub fn contract_version() -> u32 {
    CONTRACT_VERSION
}

/// Mem-parse teks pola crochet menjadi JSON `ParseResult`.
#[wasm_bindgen]
pub fn parse_pattern_json(text: &str, existing_doc_id: Option<String>) -> String {
    let result = parse_pattern_text(text, existing_doc_id.as_deref());
    serde_json::to_string(&result).unwrap_or_else(|err| {
        let fallback = ParseResult::Err {
            ok: false,
            diagnostics: vec![PatternDiagnostic {
                code: "WASM_SERIALIZE_ERROR".to_string(),
                severity: DiagnosticSeverity::Error,
                message: format!("Failed to serialize parse result: {err}"),
                line: None,
                column: None,
                end_column: None,
                node_id: None,
            }],
        };
        serde_json::to_string(&fallback).unwrap_or_else(|_| "{\"ok\":false,\"diagnostics\":[]}".to_string())
    })
}

/// Menserialisasi JSON `PatternDocument` menjadi teks pola standar (mengembalikan `{ ok, text | error }`).
#[wasm_bindgen]
pub fn serialize_pattern_json(document_json: &str) -> String {
    match serde_json::from_str::<PatternDocument>(document_json) {
        Ok(doc) => {
            let text = serialize_pattern(&doc);
            serde_json::json!({ "ok": true, "text": text }).to_string()
        }
        Err(err) => serde_json::json!({
            "ok": false,
            "error": format!("Invalid PatternDocument JSON: {err}")
        })
        .to_string(),
    }
}

/// Memvalidasi JSON `PatternDocument` dan mengembalikan JSON `PatternValidationResult`.
#[wasm_bindgen]
pub fn validate_pattern_json(document_json: &str) -> String {
    match serde_json::from_str::<PatternDocument>(document_json) {
        Ok(doc) => {
            let result = validate_pattern_document(&doc);
            serde_json::to_string(&result).unwrap_or_else(|err| {
                fallback_validation_error(&format!("Failed to serialize validation result: {err}"))
            })
        }
        Err(err) => fallback_validation_error(&format!("Invalid PatternDocument JSON: {err}")),
    }
}

fn fallback_validation_error(message: &str) -> String {
    let err_result = PatternValidationResult {
        valid: false,
        rounds: Vec::new(),
        final_stitch_count: 0,
        total_stitches_worked: 0,
        diagnostics: vec![PatternDiagnostic {
            code: "WASM_BOUNDARY_ERROR".to_string(),
            severity: DiagnosticSeverity::Error,
            message: message.to_string(),
            line: None,
            column: None,
            end_column: None,
            node_id: None,
        }],
        error_count: 1,
        warning_count: 0,
    };
    serde_json::to_string(&err_result).unwrap_or_else(|_| {
        "{\"valid\":false,\"rounds\":[],\"finalStitchCount\":0,\"totalStitchesWorked\":0,\"diagnostics\":[],\"errorCount\":1,\"warningCount\":0}".to_string()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_classic_sphere_and_matches_stitch_counts() {
        let input = [
            "Round 1: MR 6 SC (6)",
            "Round 2: INC x6 (12)",
            "Round 3: (SC, INC) x6 (18)",
            "Round 4: (2 SC, INC) x6 (24)",
            "Round 5: 24 SC (24)",
            "Round 6: (2 SC, DEC) x6 (18)",
            "Round 7: (SC, DEC) x6 (12)",
            "Round 8: DEC x6 (6)",
        ]
        .join("\n");

        let parsed = parse_pattern_text(&input, Some("doc_sphere"));
        let ParseResult::Ok { document, .. } = parsed else {
            panic!("Expected sphere fixture to parse cleanly");
        };

        assert_eq!(serialize_pattern(&document), input);

        let validation = validate_pattern_document(&document);
        assert!(validation.valid);
        assert_eq!(validation.error_count, 0);
        assert_eq!(validation.warning_count, 0);
        let counts: Vec<i32> = validation
            .rounds
            .iter()
            .map(|r| r.calculated_count)
            .collect();
        assert_eq!(counts, vec![6, 12, 18, 24, 24, 18, 12, 6]);
    }

    #[test]
    fn normalizes_variants_and_checks_ch_and_sl_st_rules() {
        let variant = "R1: mr 6sc (6)\nRnd 2: inc x6 (12)\nR3: (sc, inc) x6 (18)";
        let ParseResult::Ok { document, .. } = parse_pattern_text(variant, None) else {
            panic!("Expected variant fixture to parse");
        };
        assert_eq!(
            serialize_pattern(&document),
            "Round 1: MR 6 SC (6)\nRound 2: INC x6 (12)\nRound 3: (SC, INC) x6 (18)"
        );

        let ParseResult::Ok { document: row_doc, .. } =
            parse_pattern_text("Row 1: 10 CH, 10 SC (10)\nRow 2: CH, 10 SC (10)", None)
        else {
            panic!("Expected row+chain fixture to parse");
        };
        let row_val = validate_pattern_document(&row_doc);
        assert!(row_val.valid);
        assert!(row_val
            .diagnostics
            .iter()
            .any(|d| d.code == "CH_NOT_COUNTED" && d.severity == DiagnosticSeverity::Warning));

        let ParseResult::Ok { document: sl_doc, .. } =
            parse_pattern_text("Round 1: MR 6 SC (6)\nRound 2: 2 SL ST, 6 SC (6)", None)
        else {
            panic!("Expected sl st special context fixture to parse");
        };
        let sl_val = validate_pattern_document(&sl_doc);
        assert!(sl_val.valid);
        assert!(sl_val
            .diagnostics
            .iter()
            .any(|d| d.code == "SL_ST_SPECIAL_CONTEXT"));
    }

    #[test]
    fn reports_validation_and_syntax_errors() {
        // Declared count mismatch
        let ParseResult::Ok { document: bad_decl, .. } =
            parse_pattern_text("Round 1: MR 6 SC (6)\nRound 2: INC x6 (10)", None)
        else {
            panic!("Expected syntax to parse");
        };
        let val_decl = validate_pattern_document(&bad_decl);
        assert!(!val_decl.valid);
        assert!(val_decl
            .diagnostics
            .iter()
            .any(|d| d.code == "DECLARED_COUNT_MISMATCH"));

        // Consumed stitch mismatch
        let ParseResult::Ok {
            document: bad_consumed,
            ..
        } = parse_pattern_text("Round 1: MR 6 SC (6)\nRound 2: INC x8 (16)", None)
        else {
            panic!("Expected syntax to parse");
        };
        let val_consumed = validate_pattern_document(&bad_consumed);
        assert!(!val_consumed.valid);
        assert!(val_consumed
            .diagnostics
            .iter()
            .any(|d| d.code == "CONSUMED_STITCH_MISMATCH"));

        // Unsupported token
        let ParseResult::Err { diagnostics, .. } = parse_pattern_text("Round 1: 6 BLO (6)", None)
        else {
            panic!("Expected BLO to fail parsing");
        };
        assert!(diagnostics.iter().any(|d| d.code == "UNSUPPORTED_TOKEN"));
    }

    #[test]
    fn json_boundary_handles_malformed_input_safely() {
        let bad_val = validate_pattern_json("{not valid json");
        let parsed: PatternValidationResult =
            serde_json::from_str(&bad_val).expect("Should return structured JSON error");
        assert!(!parsed.valid);
        assert_eq!(parsed.error_count, 1);
        assert_eq!(parsed.diagnostics[0].code, "WASM_BOUNDARY_ERROR");
    }
}

