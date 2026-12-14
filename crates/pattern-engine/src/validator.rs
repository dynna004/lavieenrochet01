//! Mesin validasi dan perhitungan stitch versi Rust — setara dengan `validatePattern.ts`.
//!
//! Konsep Rust yang dipelajari di file ini:
//! - Rekursi aman untuk mengekspansi `PatternNode::Repeat`.
//! - Pengelolaan state antar-round menggunakan `Option<i32>` tanpa risiko nilai null.

use crate::parser::{MAX_REPEAT_NESTING, MAX_REPEAT_TIMES, MAX_STITCH_COUNT};
use crate::types::{
    DiagnosticSeverity, PatternDiagnostic, PatternDocument, PatternNode, PatternValidationResult,
    RoundValidationMetrics, StitchKind,
};

struct SequenceEvalResult {
    consumed: i32,
    produced: i32,
    has_magic_ring: bool,
    has_chain: bool,
    has_slip_stitch: bool,
    has_working_stitch: bool,
}

fn evaluate_sequence(
    nodes: &[PatternNode],
    line: usize,
    starts_with_magic_ring: bool,
    diagnostics: &mut Vec<PatternDiagnostic>,
    depth: usize,
    is_top_level_of_container: bool,
) -> SequenceEvalResult {
    let mut consumed = 0;
    let mut produced = 0;
    let mut has_magic_ring = false;
    let mut has_chain = false;
    let mut has_slip_stitch = false;
    let mut has_working_stitch = false;

    if depth > MAX_REPEAT_NESTING {
        diagnostics.push(PatternDiagnostic {
            code: "MAX_NESTING_EXCEEDED".to_string(),
            severity: DiagnosticSeverity::Error,
            message: format!(
                "Repeat nesting depth exceeds maximum allowed ({MAX_REPEAT_NESTING})."
            ),
            line: Some(line),
            column: None,
            end_column: None,
            node_id: None,
        });
        return SequenceEvalResult {
            consumed,
            produced,
            has_magic_ring,
            has_chain,
            has_slip_stitch,
            has_working_stitch,
        };
    }

    for (i, node) in nodes.iter().enumerate() {
        let is_last_in_container = is_top_level_of_container && i == nodes.len() - 1;

        match node {
            PatternNode::MagicRing { id } => {
                has_magic_ring = true;
                if i > 0 || !is_top_level_of_container {
                    diagnostics.push(PatternDiagnostic {
                        code: "MR_NOT_AT_START".to_string(),
                        severity: DiagnosticSeverity::Warning,
                        message: "Magic ring (MR) normally appears at the beginning of a round."
                            .to_string(),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(id.clone()),
                    });
                }
            }
            PatternNode::Stitch { id, kind, count } => {
                if *count <= 0 || *count > MAX_STITCH_COUNT {
                    diagnostics.push(PatternDiagnostic {
                        code: "INVALID_PARAMETER".to_string(),
                        severity: DiagnosticSeverity::Error,
                        message: format!(
                            "Stitch count must be an integer between 1 and {MAX_STITCH_COUNT}."
                        ),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(id.clone()),
                    });
                    continue;
                }

                if *kind == StitchKind::SlSt {
                    has_slip_stitch = true;
                    if *count > 1 || !is_last_in_container {
                        diagnostics.push(PatternDiagnostic {
                            code: "SL_ST_SPECIAL_CONTEXT".to_string(),
                            severity: DiagnosticSeverity::Warning,
                            message: "SL ST is treated as a join/closing stitch by default and is not counted toward the stitch total. Verify manually if used as a working stitch.".to_string(),
                            line: Some(line),
                            column: None,
                            end_column: None,
                            node_id: Some(id.clone()),
                        });
                    }
                    continue;
                }

                has_working_stitch = true;
                if !starts_with_magic_ring {
                    consumed += *count;
                }
                produced += *count;
            }
            PatternNode::Increase { id, count, .. } => {
                if *count <= 0 || *count > MAX_STITCH_COUNT {
                    diagnostics.push(PatternDiagnostic {
                        code: "INVALID_PARAMETER".to_string(),
                        severity: DiagnosticSeverity::Error,
                        message: format!(
                            "Increase count must be an integer between 1 and {MAX_STITCH_COUNT}."
                        ),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(id.clone()),
                    });
                    continue;
                }

                has_working_stitch = true;
                if !starts_with_magic_ring {
                    consumed += *count;
                }
                produced += *count * 2;
            }
            PatternNode::Decrease { id, count, .. } => {
                if *count <= 0 || *count > MAX_STITCH_COUNT {
                    diagnostics.push(PatternDiagnostic {
                        code: "INVALID_PARAMETER".to_string(),
                        severity: DiagnosticSeverity::Error,
                        message: format!(
                            "Decrease count must be an integer between 1 and {MAX_STITCH_COUNT}."
                        ),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(id.clone()),
                    });
                    continue;
                }

                if starts_with_magic_ring {
                    diagnostics.push(PatternDiagnostic {
                        code: "DEC_IN_MAGIC_RING".to_string(),
                        severity: DiagnosticSeverity::Error,
                        message: "Decrease (DEC) cannot be worked directly into a Magic Ring (MR)."
                            .to_string(),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(id.clone()),
                    });
                    continue;
                }

                has_working_stitch = true;
                consumed += *count * 2;
                produced += *count;
            }
            PatternNode::Chain { id, count } => {
                if *count <= 0 || *count > MAX_STITCH_COUNT {
                    diagnostics.push(PatternDiagnostic {
                        code: "INVALID_PARAMETER".to_string(),
                        severity: DiagnosticSeverity::Error,
                        message: format!(
                            "Chain count must be an integer between 1 and {MAX_STITCH_COUNT}."
                        ),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(id.clone()),
                    });
                    continue;
                }

                has_chain = true;
                diagnostics.push(PatternDiagnostic {
                    code: "CH_NOT_COUNTED".to_string(),
                    severity: DiagnosticSeverity::Warning,
                    message: "CH is treated as structural by default and is not automatically counted toward the stitch total.".to_string(),
                    line: Some(line),
                    column: None,
                    end_column: None,
                    node_id: Some(id.clone()),
                });
            }
            PatternNode::Repeat {
                id,
                times,
                children,
            } => {
                if *times <= 0 || *times > MAX_REPEAT_TIMES {
                    diagnostics.push(PatternDiagnostic {
                        code: "INVALID_PARAMETER".to_string(),
                        severity: DiagnosticSeverity::Error,
                        message: format!(
                            "Repeat times must be an integer between 1 and {MAX_REPEAT_TIMES}."
                        ),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(id.clone()),
                    });
                    continue;
                }

                if children.is_empty() {
                    diagnostics.push(PatternDiagnostic {
                        code: "EMPTY_REPEAT".to_string(),
                        severity: DiagnosticSeverity::Error,
                        message: "Repeat group must contain at least one instruction.".to_string(),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(id.clone()),
                    });
                    continue;
                }

                let inner = evaluate_sequence(
                    children,
                    line,
                    starts_with_magic_ring,
                    diagnostics,
                    depth + 1,
                    false,
                );
                consumed += inner.consumed * *times;
                produced += inner.produced * *times;
                has_magic_ring = has_magic_ring || inner.has_magic_ring;
                has_chain = has_chain || inner.has_chain;
                has_slip_stitch = has_slip_stitch || inner.has_slip_stitch;
                has_working_stitch = has_working_stitch || inner.has_working_stitch;
            }
            PatternNode::Join { .. } | PatternNode::Note { .. } => {}
            PatternNode::Round { id, .. } | PatternNode::Row { id, .. } => {
                diagnostics.push(PatternDiagnostic {
                    code: "NESTED_CONTAINER".to_string(),
                    severity: DiagnosticSeverity::Error,
                    message: "Round or Row cannot be nested inside another container.".to_string(),
                    line: Some(line),
                    column: None,
                    end_column: None,
                    node_id: Some(id.clone()),
                });
            }
        }
    }

    SequenceEvalResult {
        consumed,
        produced,
        has_magic_ring,
        has_chain,
        has_slip_stitch,
        has_working_stitch,
    }
}

/// Memvalidasi dokumen pola kanonis dan menghitung jumlah stitch per round/row.
pub fn validate_pattern_document(document: &PatternDocument) -> PatternValidationResult {
    let mut all_diagnostics = Vec::new();
    let mut rounds = Vec::new();

    let mut previous_produced: Option<i32> = None;
    let mut previous_container_type: Option<&str> = None;
    let mut last_round_number: Option<i32> = None;
    let mut last_row_number: Option<i32> = None;
    let mut saw_round = false;
    let mut saw_row = false;
    let mut total_stitches_worked = 0;

    for (idx, node) in document.instructions.iter().enumerate() {
        let line = idx + 1;

        if matches!(node, PatternNode::Note { .. }) {
            continue;
        }

        let (node_id, container_type, number, children, declared_count) = match node {
            PatternNode::Round {
                id,
                number,
                children,
                declared_count,
            } => (id, "round", *number, children, *declared_count),
            PatternNode::Row {
                id,
                number,
                children,
                declared_count,
            } => (id, "row", *number, children, *declared_count),
            _ => {
                all_diagnostics.push(PatternDiagnostic {
                    code: "TOP_LEVEL_INSTRUCTION".to_string(),
                    severity: DiagnosticSeverity::Error,
                    message: "Top-level instructions must be grouped inside a Round or Row."
                        .to_string(),
                    line: Some(line),
                    column: None,
                    end_column: None,
                    node_id: None,
                });
                continue;
            }
        };

        let mut round_diagnostics = Vec::new();
        let label = if container_type == "round" {
            saw_round = true;
            "Round"
        } else {
            saw_row = true;
            "Row"
        };

        if number <= 0 {
            round_diagnostics.push(PatternDiagnostic {
                code: "INVALID_PARAMETER".to_string(),
                severity: DiagnosticSeverity::Error,
                message: format!("{label} number must be a positive integer."),
                line: Some(line),
                column: None,
                end_column: None,
                node_id: Some(node_id.clone()),
            });
        } else {
            let prev_num = if container_type == "round" {
                last_round_number
            } else {
                last_row_number
            };
            if let Some(prev) = prev_num {
                if number != prev + 1 {
                    round_diagnostics.push(PatternDiagnostic {
                        code: "NON_SEQUENTIAL_NUMBER".to_string(),
                        severity: DiagnosticSeverity::Warning,
                        message: format!(
                            "{label} {number} does not follow sequentially after {prev}."
                        ),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(node_id.clone()),
                    });
                }
            }
            if container_type == "round" {
                last_round_number = Some(number);
            } else {
                last_row_number = Some(number);
            }
        }

        if let Some(decl) = declared_count {
            if decl < 0 {
                round_diagnostics.push(PatternDiagnostic {
                    code: "INVALID_PARAMETER".to_string(),
                    severity: DiagnosticSeverity::Error,
                    message: "Declared stitch count must be a non-negative integer.".to_string(),
                    line: Some(line),
                    column: None,
                    end_column: None,
                    node_id: Some(node_id.clone()),
                });
            }
        }

        let starts_with_magic_ring = matches!(children.first(), Some(PatternNode::MagicRing { .. }));

        if starts_with_magic_ring && container_type == "row" {
            round_diagnostics.push(PatternDiagnostic {
                code: "MR_IN_ROW".to_string(),
                severity: DiagnosticSeverity::Warning,
                message:
                    "Magic ring (MR) is typically used in a circular Round rather than a flat Row."
                        .to_string(),
                line: Some(line),
                column: None,
                end_column: None,
                node_id: Some(node_id.clone()),
            });
        }

        if starts_with_magic_ring && !rounds.is_empty() {
            round_diagnostics.push(PatternDiagnostic {
                code: "MR_AFTER_FIRST_ROUND".to_string(),
                severity: DiagnosticSeverity::Warning,
                message: "Magic ring (MR) starts a fresh ring after previous rounds. Stitch count resets from this round.".to_string(),
                line: Some(line),
                column: None,
                end_column: None,
                node_id: Some(node_id.clone()),
            });
        }

        if children.is_empty() {
            round_diagnostics.push(PatternDiagnostic {
                code: "EMPTY_ROUND_OR_ROW".to_string(),
                severity: DiagnosticSeverity::Warning,
                message: format!("{label} {number} has no instructions yet."),
                line: Some(line),
                column: None,
                end_column: None,
                node_id: Some(node_id.clone()),
            });
        }

        let eval_result = evaluate_sequence(
            children,
            line,
            starts_with_magic_ring,
            &mut round_diagnostics,
            0,
            true,
        );

        let input_count = if starts_with_magic_ring {
            None
        } else {
            previous_produced
        };
        let calculated_count = eval_result.produced;
        let has_uncounted_structural = eval_result.has_chain || eval_result.has_slip_stitch;

        if !starts_with_magic_ring {
            if let Some(prev_count) = input_count {
                if prev_count > 0
                    && eval_result.has_working_stitch
                    && eval_result.consumed != prev_count
                {
                    let is_strict = container_type == "round"
                        && previous_container_type == Some("round")
                        && !has_uncounted_structural;

                    round_diagnostics.push(PatternDiagnostic {
                        code: "CONSUMED_STITCH_MISMATCH".to_string(),
                        severity: if is_strict {
                            DiagnosticSeverity::Error
                        } else {
                            DiagnosticSeverity::Warning
                        },
                        message: format!(
                            "{label} {number} consumes {} stitches, but the previous {} produced {prev_count}.",
                            eval_result.consumed,
                            previous_container_type.unwrap_or("round")
                        ),
                        line: Some(line),
                        column: None,
                        end_column: None,
                        node_id: Some(node_id.clone()),
                    });
                }
            }
        }

        if let Some(decl) = declared_count {
            if decl >= 0 && decl != calculated_count {
                round_diagnostics.push(PatternDiagnostic {
                    code: "DECLARED_COUNT_MISMATCH".to_string(),
                    severity: if has_uncounted_structural {
                        DiagnosticSeverity::Warning
                    } else {
                        DiagnosticSeverity::Error
                    },
                    message: if has_uncounted_structural {
                        format!("Declared count ({decl}) differs from calculated count ({calculated_count}). Note: CH/SL ST are not counted automatically.")
                    } else {
                        format!("Declared count ({decl}) does not match calculated count ({calculated_count}).")
                    },
                    line: Some(line),
                    column: None,
                    end_column: None,
                    node_id: Some(node_id.clone()),
                });
            }
        }

        all_diagnostics.extend(round_diagnostics.iter().cloned());

        rounds.push(RoundValidationMetrics {
            node_id: node_id.clone(),
            container_type: container_type.to_string(),
            number,
            line,
            input_count,
            consumed_stitches: eval_result.consumed,
            produced_stitches: eval_result.produced,
            declared_count,
            calculated_count,
            starts_with_magic_ring,
            has_chain: eval_result.has_chain,
            has_slip_stitch: eval_result.has_slip_stitch,
            diagnostics: round_diagnostics,
        });

        if eval_result.produced > 0 || starts_with_magic_ring {
            previous_produced = Some(calculated_count);
            previous_container_type = Some(container_type);
        }

        total_stitches_worked += calculated_count;
    }

    if saw_round && saw_row {
        all_diagnostics.push(PatternDiagnostic {
            code: "MIXED_ROUND_AND_ROW".to_string(),
            severity: DiagnosticSeverity::Warning,
            message: "Pattern mixes circular Rounds and flat Rows. Basic 3D approximation treats them sequentially.".to_string(),
            line: None,
            column: None,
            end_column: None,
            node_id: None,
        });
    }

    let error_count = all_diagnostics
        .iter()
        .filter(|d| d.severity == DiagnosticSeverity::Error)
        .count();
    let warning_count = all_diagnostics
        .iter()
        .filter(|d| d.severity == DiagnosticSeverity::Warning)
        .count();
    let final_stitch_count = rounds.last().map(|r| r.calculated_count).unwrap_or(0);

    PatternValidationResult {
        valid: error_count == 0,
        rounds,
        final_stitch_count,
        total_stitches_worked,
        diagnostics: all_diagnostics,
        error_count,
        warning_count,
    }
}

