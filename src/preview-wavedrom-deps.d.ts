declare module 'wavedrom' {
  type Skin = { default: [unknown, unknown, [unknown, unknown, string], ...unknown[]] };

  const waveDrom: {
    waveSkin: Skin;
    renderAny(
      index: number,
      source: Record<string, unknown>,
      skin: Skin,
      notFirstSignal: boolean,
      notFirstAssign: boolean,
    ): unknown[];
  };

  export default waveDrom;
}
