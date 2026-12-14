//! Parser teks crochet versi Rust — dirancang setara 100% dengan `parsePattern.ts`.
//!
//! Konsep Rust yang dipelajari di file ini:
//! - Lexer (tokenizer) berbasis iterator karakter (`Vec<char>`) yang aman terhadap UTF-8.
//! - Recursive-descent parser dengan mutable borrow `&mut Vec<PatternDiagnostic>`.
//! - Batas keamanan eksplisit (`MAX_REPEAT_TIMES`, `MAX_REPEAT_NESTING`, `MAX_STITCH_COUNT`).

use crate::types::{
    DiagnosticSeverity, ParseResult, PatternDiagnostic, PatternDocument, PatternNode, StitchKind,
};

pub const MAX_REPEAT_TIMES: i32 = 500;
pub const MAX_REPEAT_NESTING: usize = 5;
pub const MAX_STITCH_COUNT: i32 = 2000;

#[derive(Debug, Clone, PartialEq, Eq)]
enum TokenKind {
    LParen,
    RParen,
    Comma,
    Number,
    Repeat,
    Word,
    Unknown,
}

#[derive(Debug, Clone)]
struct Token {
    kind: TokenKind,
    value: String,
    column: usize,
    end_column: usize,
}

/// Penghitung ID deterministik per proses parsing (pengganti `createId` di browser).
struct IdGen {
    counter: usize,
}

impl IdGen {
    fn new() -> Self {
        Self { counter: 0 }
    }

    fn next(&mut self) -> String {
        self.counter += 1;
        format!("node_rs_{}", self.counter)
    }
}

fn tokenize_body(body: &str, base_column: usize) -> Vec<Token> {
    let chars: Vec<char> = body.chars().collect();
    let mut tokens = Vec::new();
    let mut i = 0;

    while i < chars.len() {
        let ch = chars[i];
        if ch.is_whitespace() {
            i += 1;
            continue;
        }

        let col = base_column + i;

        match ch {
            '(' => {
                tokens.push(Token {
                    kind: TokenKind::LParen,
                    value: "(".to_string(),
                    column: col,
                    end_column: col + 1,
                });
                i += 1;
                continue;
            }
            ')' => {
                tokens.push(Token {
                    kind: TokenKind::RParen,
                    value: ")".to_string(),
                    column: col,
                    end_column: col + 1,
                });
                i += 1;
                continue;
            }
            ',' => {
                tokens.push(Token {
                    kind: TokenKind::Comma,
                    value: ",".to_string(),
                    column: col,
                    end_column: col + 1,
                });
                i += 1;
                continue;
            }
            _ => {}
        }

        // Deteksi token repeat: "x6", "X12", atau "x 6"
        if ch == 'x' || ch == 'X' {
            let mut j = i + 1;
            while j < chars.len() && chars[j].is_whitespace() {
                j += 1;
            }
            let digit_start = j;
            while j < chars.len() && chars[j].is_ascii_digit() {
                j += 1;
            }
            let boundary_ok = j == chars.len() || !chars[j].is_ascii_alphanumeric();
            if j > digit_start && boundary_ok {
                let digits: String = chars[digit_start..j].iter().collect();
                tokens.push(Token {
                    kind: TokenKind::Repeat,
                    value: digits,
                    column: col,
                    end_column: base_column + j,
                });
                i = j;
                continue;
            }
        }

        // Angka positif (juga memecah bentuk menempel seperti "6sc" -> Number("6") + Word("sc"))
        if ch.is_ascii_digit() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_digit() {
                i += 1;
            }
            let num: String = chars[start..i].iter().collect();
            tokens.push(Token {
                kind: TokenKind::Number,
                value: num,
                column: col,
                end_column: base_column + i,
            });
            continue;
        }

        // Kata alfabetik / underscore (SC, HDC, SL_ST, MR, INC, DEC, dll.)
        if ch.is_ascii_alphabetic() || ch == '_' {
            let start = i;
            while i < chars.len() && (chars[i].is_ascii_alphabetic() || chars[i] == '_') {
                i += 1;
            }
            let word: String = chars[start..i].iter().collect();
            tokens.push(Token {
                kind: TokenKind::Word,
                value: word,
                column: col,
                end_column: base_column + i,
            });
            continue;
        }

        // Simbol tak dikenal
        let start = i;
        while i < chars.len()
            && !chars[i].is_whitespace()
            && !matches!(chars[i], '(' | ')' | ',')
            && !chars[i].is_ascii_alphanumeric()
            && chars[i] != '_'
        {
            i += 1;
        }
        let raw: String = chars[start..i].iter().collect();
        tokens.push(Token {
            kind: TokenKind::Unknown,
            value: raw,
            column: col,
            end_column: base_column + i,
        });
    }

    tokens
}

struct LineExpressionParser<'a> {
    tokens: &'a [Token],
    line_number: usize,
    diagnostics: &'a mut Vec<PatternDiagnostic>,
    id_gen: &'a mut IdGen,
    cursor: usize,
}

impl<'a> LineExpressionParser<'a> {
    fn peek(&self, offset: usize) -> Option<&Token> {
        self.tokens.get(self.cursor + offset)
    }

    fn consume(&mut self) -> Option<Token> {
        if self.cursor < self.tokens.len() {
            let tok = self.tokens[self.cursor].clone();
            self.cursor += 1;
            Some(tok)
        } else {
            None
        }
    }

    fn push_error(&mut self, code: &str, message: String, token: Option<&Token>) {
        self.diagnostics.push(PatternDiagnostic {
            code: code.to_string(),
            severity: DiagnosticSeverity::Error,
            message,
            line: Some(self.line_number),
            column: Some(token.map(|t| t.column).unwrap_or(1)),
            end_column: Some(token.map(|t| t.end_column).unwrap_or(2)),
            node_id: None,
        });
    }

    fn parse_sequence(&mut self, stop_on_rparen: bool, nesting_depth: usize) -> Vec<PatternNode> {
        let mut nodes = Vec::new();

        while let Some(next) = self.peek(0).cloned() {
            if stop_on_rparen && next.kind == TokenKind::RParen {
                break;
            }

            if next.kind == TokenKind::RParen {
                self.push_error(
                    "UNEXPECTED_RPAREN",
                    "Unexpected closing parenthesis ')'.".to_string(),
                    Some(&next),
                );
                self.consume();
                continue;
            }

            if next.kind == TokenKind::Comma {
                self.push_error(
                    "UNEXPECTED_COMMA",
                    "Unexpected comma without a preceding instruction.".to_string(),
                    Some(&next),
                );
                self.consume();
                continue;
            }

            let item = self.parse_item(nesting_depth);
            let item_is_mr = matches!(item, Some(PatternNode::MagicRing { .. }));
            if let Some(node) = item {
                nodes.push(node);
            }

            let Some(after) = self.peek(0).cloned() else {
                break;
            };

            if stop_on_rparen && after.kind == TokenKind::RParen {
                break;
            }

            if after.kind == TokenKind::Comma {
                self.consume();
                let following = self.peek(0);
                let is_trailing = following.is_none()
                    || (stop_on_rparen && following.map(|t| &t.kind) == Some(&TokenKind::RParen));
                if is_trailing {
                    self.push_error(
                        "TRAILING_COMMA",
                        "Trailing comma must be followed by another instruction.".to_string(),
                        Some(&after),
                    );
                }
            } else if !item_is_mr {
                self.push_error(
                    "MISSING_SEPARATOR",
                    format!("Expected ',' before '{}'.", after.value),
                    Some(&after),
                );
            }
        }

        nodes
    }

    fn parse_item(&mut self, nesting_depth: usize) -> Option<PatternNode> {
        let next = self.peek(0)?.clone();
        if next.kind == TokenKind::LParen {
            return self.parse_repeat_group(nesting_depth);
        }

        let atom = self.parse_atomic_instruction()?;

        if let Some(repeat_tok) = self.peek(0).cloned() {
            if repeat_tok.kind == TokenKind::Repeat {
                if nesting_depth + 1 > MAX_REPEAT_NESTING {
                    self.push_error(
                        "MAX_NESTING_EXCEEDED",
                        format!("Repeat nesting depth cannot exceed {MAX_REPEAT_NESTING}."),
                        Some(&repeat_tok),
                    );
                    self.consume();
                    return None;
                }

                self.consume();
                let times = repeat_tok.value.parse::<i32>().unwrap_or(0);
                if times <= 0 || times > MAX_REPEAT_TIMES {
                    self.push_error(
                        "INVALID_REPEAT_COUNT",
                        format!("Repeat count must be between 1 and {MAX_REPEAT_TIMES}."),
                        Some(&repeat_tok),
                    );
                    return None;
                }

                if matches!(atom, PatternNode::MagicRing { .. }) {
                    self.push_error(
                        "INVALID_REPEAT_TARGET",
                        "Magic ring (MR) cannot be directly repeated with xN.".to_string(),
                        Some(&repeat_tok),
                    );
                    return None;
                }

                return Some(PatternNode::Repeat {
                    id: self.id_gen.next(),
                    times,
                    children: vec![atom],
                });
            }
        }

        Some(atom)
    }

    fn parse_repeat_group(&mut self, nesting_depth: usize) -> Option<PatternNode> {
        let open_tok = self.consume()?; // '('
        if nesting_depth + 1 > MAX_REPEAT_NESTING {
            self.push_error(
                "MAX_NESTING_EXCEEDED",
                format!("Repeat nesting depth cannot exceed {MAX_REPEAT_NESTING}."),
                Some(&open_tok),
            );
        }

        let children = self.parse_sequence(true, nesting_depth + 1);

        let close_tok = match self.peek(0).cloned() {
            Some(tok) if tok.kind == TokenKind::RParen => {
                self.consume();
                tok
            }
            _ => {
                self.push_error(
                    "UNCLOSED_GROUP",
                    "Unclosed repeat group: missing ')'.".to_string(),
                    Some(&open_tok),
                );
                return None;
            }
        };

        if children.is_empty() {
            self.push_error(
                "EMPTY_REPEAT_GROUP",
                "Repeat group cannot be empty.".to_string(),
                Some(&open_tok),
            );
            return None;
        }

        let repeat_tok = match self.peek(0).cloned() {
            Some(tok) if tok.kind == TokenKind::Repeat => {
                self.consume();
                tok
            }
            _ => {
                self.push_error(
                    "MISSING_REPEAT_MULTIPLIER",
                    "Repeat group '(...)' must be followed by a multiplier like 'x6'.".to_string(),
                    Some(&close_tok),
                );
                return None;
            }
        };

        let times = repeat_tok.value.parse::<i32>().unwrap_or(0);
        if times <= 0 || times > MAX_REPEAT_TIMES {
            self.push_error(
                "INVALID_REPEAT_COUNT",
                format!("Repeat count must be between 1 and {MAX_REPEAT_TIMES}."),
                Some(&repeat_tok),
            );
            return None;
        }

        Some(PatternNode::Repeat {
            id: self.id_gen.next(),
            times,
            children,
        })
    }

    fn parse_atomic_instruction(&mut self) -> Option<PatternNode> {
        let mut count: i32 = 1;
        let mut has_explicit_count = false;
        let mut count_token: Option<Token> = None;

        if self.peek(0).map(|t| &t.kind) == Some(&TokenKind::Number) {
            let tok = self.consume()?;
            has_explicit_count = true;
            let parsed = tok.value.parse::<i32>().unwrap_or(0);
            if parsed <= 0 || parsed > MAX_STITCH_COUNT {
                self.push_error(
                    "INVALID_STITCH_COUNT",
                    format!("Stitch count must be between 1 and {MAX_STITCH_COUNT}."),
                    Some(&tok),
                );
                return None;
            }
            count = parsed;
            count_token = Some(tok);
        }

        let Some(word_tok) = self.peek(0).cloned() else {
            self.push_error(
                "MISSING_STITCH_AFTER_COUNT",
                format!(
                    "Expected a crochet instruction after count '{}'.",
                    count_token.as_ref().map(|t| t.value.as_str()).unwrap_or("")
                ),
                count_token.as_ref(),
            );
            return None;
        };

        if word_tok.kind != TokenKind::Word {
            self.push_error(
                "UNSUPPORTED_TOKEN",
                format!("Unsupported crochet token '{}'.", word_tok.value),
                Some(&word_tok),
            );
            self.consume();
            return None;
        }

        let upper = word_tok.value.to_ascii_uppercase();
        match upper.as_str() {
            "MR" => {
                self.consume();
                if has_explicit_count {
                    self.push_error(
                        "INVALID_MR_COUNT",
                        "Magic ring (MR) does not take a leading count.".to_string(),
                        count_token.as_ref(),
                    );
                    return None;
                }
                Some(PatternNode::MagicRing {
                    id: self.id_gen.next(),
                })
            }
            "CH" => {
                self.consume();
                Some(PatternNode::Chain {
                    id: self.id_gen.next(),
                    count,
                })
            }
            "INC" => {
                self.consume();
                Some(PatternNode::Increase {
                    id: self.id_gen.next(),
                    stitch: StitchKind::SC,
                    count,
                })
            }
            "DEC" => {
                self.consume();
                Some(PatternNode::Decrease {
                    id: self.id_gen.next(),
                    stitch: StitchKind::SC,
                    count,
                })
            }
            "SL" if self
                .peek(1)
                .map(|t| t.kind == TokenKind::Word && t.value.eq_ignore_ascii_case("ST"))
                .unwrap_or(false) =>
            {
                self.consume();
                self.consume();
                Some(PatternNode::Stitch {
                    id: self.id_gen.next(),
                    kind: StitchKind::SlSt,
                    count,
                })
            }
            "SLST" | "SL_ST" => {
                self.consume();
                Some(PatternNode::Stitch {
                    id: self.id_gen.next(),
                    kind: StitchKind::SlSt,
                    count,
                })
            }
            "SC" | "HDC" | "DC" => {
                let stitch_kind = match upper.as_str() {
                    "HDC" => StitchKind::HDC,
                    "DC" => StitchKind::DC,
                    _ => StitchKind::SC,
                };
                self.consume();

                if let Some(next_word) = self.peek(0).cloned() {
                    if next_word.kind == TokenKind::Word {
                        if next_word.value.eq_ignore_ascii_case("INC") {
                            self.consume();
                            return Some(PatternNode::Increase {
                                id: self.id_gen.next(),
                                stitch: stitch_kind,
                                count,
                            });
                        }
                        if next_word.value.eq_ignore_ascii_case("DEC") {
                            self.consume();
                            return Some(PatternNode::Decrease {
                                id: self.id_gen.next(),
                                stitch: stitch_kind,
                                count,
                            });
                        }
                    }
                }

                Some(PatternNode::Stitch {
                    id: self.id_gen.next(),
                    kind: stitch_kind,
                    count,
                })
            }
            "JOIN" => {
                self.consume();
                if has_explicit_count {
                    self.push_error(
                        "INVALID_JOIN_COUNT",
                        "JOIN instruction does not take a leading count.".to_string(),
                        count_token.as_ref(),
                    );
                    return None;
                }
                let Some(method_tok) = self.peek(0).cloned() else {
                    self.push_error(
                        "MISSING_JOIN_METHOD",
                        "JOIN requires a method name (e.g. JOIN SL_ST).".to_string(),
                        Some(&word_tok),
                    );
                    return None;
                };
                if method_tok.kind != TokenKind::Word {
                    self.push_error(
                        "MISSING_JOIN_METHOD",
                        "JOIN requires a method name (e.g. JOIN SL_ST).".to_string(),
                        Some(&word_tok),
                    );
                    return None;
                }
                self.consume();
                Some(PatternNode::Join {
                    id: self.id_gen.next(),
                    method: method_tok.value.to_ascii_uppercase(),
                })
            }
            _ => {
                self.push_error(
                    "UNSUPPORTED_TOKEN",
                    format!("Unsupported crochet instruction '{}'.", word_tok.value),
                    Some(&word_tok),
                );
                self.consume();
                None
            }
        }
    }
}

/// Memisahkan header "Round N:", "Row N:", "Rnd N:", atau "R1:" tanpa dependency regex eksternal.
fn parse_line_header(trimmed: &str) -> Option<(String, String, usize, &str)> {
    let colon_idx = trimmed.find(':')?;
    let header_part = trimmed[..colon_idx].trim();
    let rest = &trimmed[colon_idx + 1..];

    let lower = header_part.to_ascii_lowercase();
    let (keyword, num_slice) = if let Some(s) = lower.strip_prefix("round") {
        ("round", s.trim())
    } else if let Some(s) = lower.strip_prefix("rnd") {
        ("rnd", s.trim())
    } else if let Some(s) = lower.strip_prefix("row") {
        ("row", s.trim())
    } else if let Some(s) = lower.strip_prefix('r') {
        ("r", s.trim())
    } else {
        return None;
    };

    if !num_slice.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }

    Some((keyword.to_string(), num_slice.to_string(), colon_idx, rest))
}

/// Mengekstrak trailing declared count "(12)" di ujung baris jika isinya bilangan bulat.
fn extract_trailing_declared_count(raw_body: &str) -> (&str, Option<(usize, &str)>) {
    let trimmed_end = raw_body.trim_end();
    if !trimmed_end.ends_with(')') {
        return (raw_body, None);
    }

    let Some(open_idx) = trimmed_end.rfind('(') else {
        return (raw_body, None);
    };

    let inner = trimmed_end[open_idx + 1..trimmed_end.len() - 1].trim();
    let is_signed_int = !inner.is_empty()
        && ((inner.starts_with('-')
            && inner.len() > 1
            && inner[1..].chars().all(|c| c.is_ascii_digit()))
            || inner.chars().all(|c| c.is_ascii_digit()));

    if is_signed_int {
        (&raw_body[..open_idx], Some((open_idx, inner)))
    } else {
        (raw_body, None)
    }
}

/// Titik masuk utama parser Rust.
pub fn parse_pattern_text(text: &str, existing_doc_id: Option<&str>) -> ParseResult {
    let mut diagnostics = Vec::new();
    let mut instructions = Vec::new();
    let mut id_gen = IdGen::new();

    for (idx, raw_line) in text.lines().enumerate() {
        let line_number = idx + 1;
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }

        let leading_spaces = raw_line.chars().take_while(|c| c.is_whitespace()).count();

        if let Some(note_body) = trimmed
            .strip_prefix('#')
            .or_else(|| trimmed.strip_prefix("//"))
        {
            instructions.push(PatternNode::Note {
                id: id_gen.next(),
                text: note_body.trim().to_string(),
            });
            continue;
        }

        let Some((keyword, num_str, colon_idx, raw_body)) = parse_line_header(trimmed) else {
            diagnostics.push(PatternDiagnostic {
                code: "INVALID_LINE_HEADER".to_string(),
                severity: DiagnosticSeverity::Error,
                message: "Each pattern line must start with 'Round N:', 'Row N:', or 'R1:' (or '#' for notes).".to_string(),
                line: Some(line_number),
                column: Some(leading_spaces + 1),
                end_column: Some(leading_spaces + trimmed.chars().count().max(1) + 1),
                node_id: None,
            });
            continue;
        };

        let body_start_column = leading_spaces + colon_idx + 2;

        if num_str.is_empty() {
            diagnostics.push(PatternDiagnostic {
                code: "MISSING_ROUND_NUMBER".to_string(),
                severity: DiagnosticSeverity::Error,
                message: format!(
                    "Missing {} number before ':'.",
                    if keyword == "row" { "row" } else { "round" }
                ),
                line: Some(line_number),
                column: Some(leading_spaces + 1),
                end_column: Some(body_start_column),
                node_id: None,
            });
            continue;
        }

        let round_number = num_str.parse::<i32>().unwrap_or(0);
        if round_number <= 0 {
            diagnostics.push(PatternDiagnostic {
                code: "INVALID_ROUND_NUMBER".to_string(),
                severity: DiagnosticSeverity::Error,
                message: format!(
                    "{} number must be a positive integer.",
                    if keyword == "row" { "Row" } else { "Round" }
                ),
                line: Some(line_number),
                column: Some(leading_spaces + 1),
                end_column: Some(body_start_column),
                node_id: None,
            });
            continue;
        }

        let (working_body, trailing_decl) = extract_trailing_declared_count(raw_body);
        let mut declared_count = None;

        if let Some((paren_offset, inner_str)) = trailing_decl {
            let parsed_decl = inner_str.parse::<i32>().unwrap_or(-1);
            if parsed_decl < 0 || parsed_decl > MAX_STITCH_COUNT * 10 {
                let err_col = body_start_column + paren_offset;
                diagnostics.push(PatternDiagnostic {
                    code: "INVALID_DECLARED_COUNT".to_string(),
                    severity: DiagnosticSeverity::Error,
                    message: format!(
                        "Declared stitch count '{inner_str}' must be a non-negative integer."
                    ),
                    line: Some(line_number),
                    column: Some(err_col),
                    end_column: Some(err_col + inner_str.len() + 2),
                    node_id: None,
                });
                continue;
            }
            declared_count = Some(parsed_decl);
        }

        let tokens = tokenize_body(working_body, body_start_column);
        let mut expr_parser = LineExpressionParser {
            tokens: &tokens,
            line_number,
            diagnostics: &mut diagnostics,
            id_gen: &mut id_gen,
            cursor: 0,
        };
        let children = expr_parser.parse_sequence(false, 0);

        let node = if keyword == "row" {
            PatternNode::Row {
                id: id_gen.next(),
                number: round_number,
                children,
                declared_count,
            }
        } else {
            PatternNode::Round {
                id: id_gen.next(),
                number: round_number,
                children,
                declared_count,
            }
        };
        instructions.push(node);
    }

    let has_errors = diagnostics
        .iter()
        .any(|d| d.severity == DiagnosticSeverity::Error);

    if has_errors {
        ParseResult::Err {
            ok: false,
            diagnostics,
        }
    } else {
        ParseResult::Ok {
            ok: true,
            document: PatternDocument {
                id: existing_doc_id.unwrap_or("pattern_rs").to_string(),
                instructions,
                metadata: None,
            },
            diagnostics,
        }
    }
}

