/** Placeholder shown while a page loads, so taps feel instant. */
export default function Loading() {
  return (
    <div className="wrap page" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div className="skel" style={{ height: 44, width: '55%' }} />
      <div className="skel" style={{ height: 16, width: '35%' }} />
      <div className="grid">{Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="card"><div className="ph skel" /><div className="bd"><div className="skel" style={{ height: 22, width: '70%' }} /><div className="skel" style={{ height: 14, width: '50%' }} /></div></div>
      ))}</div>
    </div>
  );
}
