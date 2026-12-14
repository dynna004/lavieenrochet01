import { createId } from "../../shared";
import type { PatternDocument } from "./types";

export function createEmptyPatternDocument(id?: string): PatternDocument {
  return {
    id: id ?? createId("pattern"),
    instructions: [],
  };
}
