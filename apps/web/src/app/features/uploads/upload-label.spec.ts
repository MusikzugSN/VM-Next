import { uploadLabel } from './upload-label';

describe('uploadLabel (N-12, N-14)', () => {
  const score = { name: 'Böhmischer Traum' };
  const voice = { name: 'Trompete 1 in B' };
  const fileName = 'Partitur.pdf';

  it('names the file whenever the score or the voice is unknown', () => {
    expect(uploadLabel({ score, voice, fileName })).toEqual({ title: 'Böhmischer Traum', detail: 'Trompete 1 in B' });
    expect(uploadLabel({ score, voice: null, fileName })).toEqual({ title: 'Böhmischer Traum', detail: 'Partitur.pdf' });
    expect(uploadLabel({ score: null, voice, fileName })).toEqual({ title: 'Partitur.pdf', detail: 'Trompete 1 in B' });
    expect(uploadLabel({ score: null, voice: null, fileName })).toEqual({ title: 'Partitur.pdf', detail: null });
  });
});
