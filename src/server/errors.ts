/** Error previsto, con un mensaje que se puede enseñar al usuario. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
export const notFound = (what = 'Eso') => new AppError(404, `${what} ya no existe.`);
