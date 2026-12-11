export const CHECK_SECTIONS = ['violations', 'data-quality', 'deadlines'] as const;
export type CheckSection = (typeof CHECK_SECTIONS)[number];
