/** Decorative page atmosphere: slow light fields and film grain. Hidden from assistive technology; never interactive. */
export function AmbientBackground({ grain = true }: { grain?: boolean }) {
  return (
    <div aria-hidden="true">
      <div className="ambient">
        <div className="ambient-field ambient-field--sapphire" />
        <div className="ambient-field ambient-field--slate" />
        <div className="ambient-field ambient-field--silver" />
      </div>
      {grain ? <div className="grain" /> : null}
    </div>
  );
}
