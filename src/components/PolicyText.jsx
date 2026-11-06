// Shows a site text (e.g. the Cancellation Policy) saved by admins: lines starting with "## " are
// headings, blank lines separate paragraphs. Plain text only (nothing is rendered as HTML).
export default function PolicyText({ body, headingLevel = 3 }) {
  const Heading = `h${headingLevel}`
  const blocks = []
  let para = []
  const flush = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join(' ') })
    para = []
  }
  for (const raw of (body || '').split('\n')) {
    const line = raw.trim()
    if (line.startsWith('## ')) {
      flush()
      blocks.push({ type: 'h', text: line.slice(3) })
    } else if (!line) flush()
    else para.push(line)
  }
  flush()
  return (
    <div className="policy-text">
      {blocks.map((b, i) => (b.type === 'h' ? <Heading key={i}>{b.text}</Heading> : <p key={i}>{b.text}</p>))}
    </div>
  )
}
