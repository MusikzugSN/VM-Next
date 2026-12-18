import { ApiProblem } from '../../core/api/api-problem';
import { nameProblemCode } from './name-dialog';

describe('nameProblemCode', () => {
  it('turns a taken name into the field error of the name', () => {
    expect(nameProblemCode(new ApiProblem(409, 'name-taken'))).toBe('name_taken');
  });

  it('takes the validation code of the name field', () => {
    expect(nameProblemCode(new ApiProblem(400, 'validation-failed', [{ path: '/body/name', code: 'too_big' }]))).toBe('too_big');
  });

  it('leaves other problems to the snackbar', () => {
    expect(nameProblemCode(new ApiProblem(400, 'validation-failed', [{ path: '/body/other', code: 'too_big' }]))).toBeNull();
    expect(nameProblemCode(new ApiProblem(500, 'internal-error'))).toBeNull();
    expect(nameProblemCode(new Error('x'))).toBeNull();
  });
});
