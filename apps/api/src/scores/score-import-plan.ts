import type { FieldDef } from '../common/custom-fields';

export type ImportFixedFields = {
  title: string;
  composer: string | null;
  arranger: string | null;
  publisher: string | null;
  publisherNumber: string | null;
  durationSeconds: number | null;
};

export interface ScoreState {
  id: string;
  fixed: ImportFixedFields;
  custom: Record<string, unknown>;
  isNew: boolean;
  changed: boolean;
}

export interface FieldPlan extends FieldDef {
  isNew: boolean;
  target: string;
  added: Map<string, string>;
  byLabel: Map<string, string>;
}

export interface FolderPlan {
  id: string;
  ensembleId: string;
  name: string;
  isNew: boolean;
  touched: boolean;
  entries: Map<string, string>;
  numbers: Map<string, string>;
  added: { scoreId: string; number: string; numberSuffix: string | null }[];
}

export interface FolderRequest {
  ensembleId: string;
  names: ReadonlyMap<string, string>;
}

export interface StoredFolder {
  id: string;
  name: string;
  entries: { scoreId: string; number: string; numberSuffix: string | null }[];
}

export interface ImportSource {
  fields: FieldDef[];
  folders: StoredFolder[];
  scores: { id: string; fixed: ImportFixedFields; custom: Record<string, unknown> }[];
}

export interface ImportPlan {
  fields: readonly FieldPlan[];
  folders: readonly FolderPlan[];
  states: readonly ScoreState[];
}
