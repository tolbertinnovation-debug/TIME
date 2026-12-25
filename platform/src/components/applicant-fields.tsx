// What a student tells the registrar when applying, from the Apply page or a registration link.
export function ApplicantFields() {
  return (
    <>
      <div className="field"><label htmlFor="county">County you live in</label><input id="county" name="county" type="text" required maxLength={60} autoComplete="address-level1" placeholder="e.g. Margibi" /></div>
      <div className="field"><label htmlFor="work">Current work <span className="muted">(optional)</span></label><input id="work" name="work" type="text" maxLength={100} placeholder="e.g. Grade 3 teacher" /></div>
      <div className="field"><label htmlFor="note">Anything the registrar should know <span className="muted">(optional)</span></label><textarea id="note" name="note" maxLength={500} /></div>
    </>
  );
}
