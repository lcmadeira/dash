/** `Date` com o relógio parado em `iso`, para os contextos vm dos testes. */
export const dateAt = iso => class extends Date {
  constructor(...args) { super(...(args.length ? args : [iso])); }
  static now() { return new Date(iso).getTime(); }
};
