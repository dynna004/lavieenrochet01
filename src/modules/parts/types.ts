import type { PatternDocument } from "../pattern-domain";

export type Vector3Tuple = [number, number, number];

export interface PartTransform {
  position: Vector3Tuple;
  rotation: Vector3Tuple;
  scale: Vector3Tuple;
}

export interface PartAppearance {
  color: string;
}

export interface AmigurumiPart {
  id: string;
  name: string;
  pattern: PatternDocument;
  transform: PartTransform;
  appearance: PartAppearance;
  order: number;
  visible: boolean;
}

export const SUGGESTED_PART_NAMES = ["Head", "Body", "Arm", "Leg", "Ear", "Tail"] as const;

export const DEFAULT_PART_COLORS = [
  "#d97757",
  "#7b9e89",
  "#d4a373",
  "#8e9aaf",
  "#c97b84",
  "#b08968",
] as const;
