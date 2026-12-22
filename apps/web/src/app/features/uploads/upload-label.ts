interface LabelledUpload {
  readonly score: { readonly name: string } | null;
  readonly voice: { readonly name: string } | null;
  readonly fileName: string;
}

export function uploadLabel({ score, voice, fileName }: LabelledUpload): { title: string; detail: string | null } {
  if (!score) return { title: fileName, detail: voice?.name ?? null };
  return { title: score.name, detail: voice?.name ?? fileName };
}
