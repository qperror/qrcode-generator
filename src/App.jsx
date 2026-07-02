import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import './App.css'

const TYPES = [
  { id: 'link', label: 'Link', icon: 'link', placeholder: 'https://example.com' },
  { id: 'text', label: 'Text', icon: 'text', placeholder: 'Any words, notes, or a message…' },
  { id: 'email', label: 'Email', icon: 'mail' },
  { id: 'phone', label: 'Phone', icon: 'phone', placeholder: '+1 555 123 4567' },
  { id: 'wifi', label: 'Wi-Fi', icon: 'wifi' },
]

const FG_SWATCHES = ['#0f172a', '#111827', '#8b5cf6', '#0ea5e9', '#16a34a', '#e11d48', '#ea580c']
const BG_SWATCHES = ['#ffffff', '#f8fafc', '#fef3c7', '#e0f2fe', '#f0fdf4', '#fce7f3']

const ECC_LEVELS = [
  { id: 'L', label: 'Low', hint: '7%' },
  { id: 'M', label: 'Medium', hint: '15%' },
  { id: 'Q', label: 'Quartile', hint: '25%' },
  { id: 'H', label: 'High', hint: '30%' },
]

// Escape special characters for the WIFI: payload format.
function escapeWifi(value) {
  return value.replace(/([\\;,":])/g, '\\$1')
}

function buildPayload(type, fields) {
  switch (type) {
    case 'link': {
      const v = fields.link.trim()
      if (!v) return ''
      return /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`
    }
    case 'text':
      return fields.text
    case 'email': {
      const to = fields.emailTo.trim()
      if (!to) return ''
      const params = []
      if (fields.emailSubject.trim()) params.push(`subject=${encodeURIComponent(fields.emailSubject)}`)
      if (fields.emailBody.trim()) params.push(`body=${encodeURIComponent(fields.emailBody)}`)
      return `mailto:${to}${params.length ? `?${params.join('&')}` : ''}`
    }
    case 'phone': {
      const v = fields.phone.replace(/[^\d+]/g, '')
      return v ? `tel:${v}` : ''
    }
    case 'wifi': {
      const ssid = fields.wifiSsid.trim()
      if (!ssid) return ''
      const auth = fields.wifiAuth
      const parts = [`T:${auth}`, `S:${escapeWifi(ssid)}`]
      if (auth !== 'nopass' && fields.wifiPassword) parts.push(`P:${escapeWifi(fields.wifiPassword)}`)
      if (fields.wifiHidden) parts.push('H:true')
      return `WIFI:${parts.join(';')};;`
    }
    default:
      return ''
  }
}

const ICONS = {
  link: 'M13.828 10.172a4 4 0 0 0-5.656 0l-3 3a4 4 0 1 0 5.656 5.656l1.5-1.5M10.172 13.828a4 4 0 0 0 5.656 0l3-3a4 4 0 1 0-5.656-5.656l-1.5 1.5',
  text: 'M4 6h16M4 12h16M4 18h10',
  mail: 'M3 7l9 6 9-6M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  phone: 'M4 4h4l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 3 5a1 1 0 0 1 1-1z',
  wifi: 'M5 12.5a10 10 0 0 1 14 0M8.5 15.8a5 5 0 0 1 7 0M12 19h.01',
  download: 'M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2',
  copy: 'M9 9V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-4M4 9h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z',
  check: 'M5 13l4 4L19 7',
  reset: 'M4 4v5h5M20 20v-5h-5M20 9a8 8 0 0 0-14.9-3M4 15a8 8 0 0 0 14.9 3',
}

function Icon({ name, ...props }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d={ICONS[name]} />
    </svg>
  )
}

const DEFAULTS = {
  fg: '#0f172a',
  bg: '#ffffff',
  ecc: 'M',
  margin: 2,
  transparent: false,
}

export default function App() {
  const [type, setType] = useState('link')
  const [fields, setFields] = useState({
    link: '',
    text: '',
    emailTo: '', emailSubject: '', emailBody: '',
    phone: '',
    wifiSsid: '', wifiPassword: '', wifiAuth: 'WPA', wifiHidden: false,
  })
  const [fg, setFg] = useState(DEFAULTS.fg)
  const [bg, setBg] = useState(DEFAULTS.bg)
  const [transparent, setTransparent] = useState(DEFAULTS.transparent)
  const [ecc, setEcc] = useState(DEFAULTS.ecc)
  const [margin, setMargin] = useState(DEFAULTS.margin)

  const [svg, setSvg] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const payload = useMemo(() => buildPayload(type, fields), [type, fields])

  const options = useMemo(() => ({
    errorCorrectionLevel: ecc,
    margin: Number(margin),
    color: { dark: fg, light: transparent ? '#00000000' : bg },
  }), [ecc, margin, fg, bg, transparent])

  // Render live SVG preview whenever inputs change. Kept in an async
  // helper so state updates never fire synchronously during the effect.
  useEffect(() => {
    let cancelled = false
    async function render() {
      if (!payload) {
        if (!cancelled) { setSvg(''); setError('') }
        return
      }
      try {
        const out = await QRCode.toString(payload, { ...options, type: 'svg', width: 320 })
        if (!cancelled) { setSvg(out); setError('') }
      } catch (err) {
        if (cancelled) return
        setSvg('')
        setError(err?.message?.includes('too big') || err?.message?.includes('code length')
          ? 'This content is too long for a QR code. Try shortening it.'
          : 'Could not generate a QR code from this input.')
      }
    }
    render()
    return () => { cancelled = true }
  }, [payload, options])

  const update = (patch) => setFields((f) => ({ ...f, ...patch }))

  const filename = useMemo(() => {
    const base = payload
      .replace(/^https?:\/\//, '')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'qr-code'
    return base
  }, [payload])

  async function downloadPng(scale) {
    if (!payload) return
    const url = await QRCode.toDataURL(payload, {
      ...options,
      margin: Number(margin),
      width: scale,
    })
    triggerDownload(url, `${filename}.png`)
  }

  function downloadSvg() {
    if (!svg) return
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    triggerDownload(url, `${filename}.svg`)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function triggerDownload(url, name) {
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  async function copyImage() {
    if (!payload) return
    try {
      const url = await QRCode.toDataURL(payload, { ...options, width: 1024 })
      const blob = await (await fetch(url)).blob()
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setError('Copying images is not supported in this browser.')
    }
  }

  function resetStyle() {
    setFg(DEFAULTS.fg)
    setBg(DEFAULTS.bg)
    setTransparent(DEFAULTS.transparent)
    setEcc(DEFAULTS.ecc)
    setMargin(DEFAULTS.margin)
  }

  const activeType = TYPES.find((t) => t.id === type)

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
              <path d="M14 14h3v3M20 14v.01M20 20v.01M17 20h.01M20 17h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </span>
          <span className="brand-name">QR<span>craft</span></span>
        </div>
        <span className="tagline">Turn any link or text into a beautiful QR code</span>
      </header>

      <main className="layout">
        {/* ---------------- Controls ---------------- */}
        <section className="panel controls" aria-label="QR code settings">
          <div className="tabs" role="tablist">
            {TYPES.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={type === t.id}
                className={`tab ${type === t.id ? 'active' : ''}`}
                onClick={() => setType(t.id)}
              >
                <Icon name={t.icon} className="tab-icon" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="fields">
            {type === 'link' && (
              <Field label="Website URL">
                <input
                  autoFocus
                  type="text"
                  inputMode="url"
                  placeholder={activeType.placeholder}
                  value={fields.link}
                  onChange={(e) => update({ link: e.target.value })}
                />
              </Field>
            )}

            {type === 'text' && (
              <Field label="Plain text">
                <textarea
                  rows={4}
                  placeholder={activeType.placeholder}
                  value={fields.text}
                  onChange={(e) => update({ text: e.target.value })}
                />
              </Field>
            )}

            {type === 'email' && (
              <>
                <Field label="Recipient">
                  <input type="email" placeholder="hello@example.com"
                    value={fields.emailTo} onChange={(e) => update({ emailTo: e.target.value })} />
                </Field>
                <Field label="Subject">
                  <input type="text" placeholder="Optional subject"
                    value={fields.emailSubject} onChange={(e) => update({ emailSubject: e.target.value })} />
                </Field>
                <Field label="Message">
                  <textarea rows={3} placeholder="Optional message"
                    value={fields.emailBody} onChange={(e) => update({ emailBody: e.target.value })} />
                </Field>
              </>
            )}

            {type === 'phone' && (
              <Field label="Phone number">
                <input type="tel" placeholder={activeType.placeholder}
                  value={fields.phone} onChange={(e) => update({ phone: e.target.value })} />
              </Field>
            )}

            {type === 'wifi' && (
              <>
                <Field label="Network name (SSID)">
                  <input type="text" placeholder="MyNetwork"
                    value={fields.wifiSsid} onChange={(e) => update({ wifiSsid: e.target.value })} />
                </Field>
                <div className="row">
                  <Field label="Security">
                    <select value={fields.wifiAuth} onChange={(e) => update({ wifiAuth: e.target.value })}>
                      <option value="WPA">WPA / WPA2</option>
                      <option value="WEP">WEP</option>
                      <option value="nopass">No password</option>
                    </select>
                  </Field>
                  {fields.wifiAuth !== 'nopass' && (
                    <Field label="Password">
                      <input type="text" placeholder="Network password"
                        value={fields.wifiPassword} onChange={(e) => update({ wifiPassword: e.target.value })} />
                    </Field>
                  )}
                </div>
                <label className="checkbox">
                  <input type="checkbox" checked={fields.wifiHidden}
                    onChange={(e) => update({ wifiHidden: e.target.checked })} />
                  <span>Hidden network</span>
                </label>
              </>
            )}
          </div>

          <div className="divider">
            <span>Style</span>
            <button className="link-btn" onClick={resetStyle}>
              <Icon name="reset" className="mini-icon" /> Reset
            </button>
          </div>

          <div className="style-grid">
            <ColorControl label="Foreground" value={fg} onChange={setFg} swatches={FG_SWATCHES} />
            <ColorControl label="Background" value={bg} onChange={setBg} swatches={BG_SWATCHES}
              disabled={transparent} />
          </div>

          <label className="checkbox">
            <input type="checkbox" checked={transparent}
              onChange={(e) => setTransparent(e.target.checked)} />
            <span>Transparent background</span>
          </label>

          <Field label="Error correction" hint="Higher levels stay scannable even if damaged.">
            <div className="segmented">
              {ECC_LEVELS.map((l) => (
                <button key={l.id}
                  className={`seg ${ecc === l.id ? 'active' : ''}`}
                  onClick={() => setEcc(l.id)}
                  title={`${l.label} · recovers ~${l.hint}`}>
                  {l.id}
                </button>
              ))}
            </div>
          </Field>

          <Field label={`Quiet zone · ${margin}`}>
            <input className="slider" type="range" min="0" max="8" step="1"
              value={margin} onChange={(e) => setMargin(e.target.value)} />
          </Field>
        </section>

        {/* ---------------- Preview ---------------- */}
        <section className="panel preview" aria-label="QR code preview">
          <div className="preview-stage">
            <div
              className={`qr-frame ${!svg ? 'empty' : ''} ${transparent ? 'checkerboard' : ''}`}
              style={{ background: svg && !transparent ? bg : undefined }}
            >
              {svg ? (
                <div className="qr-svg" dangerouslySetInnerHTML={{ __html: svg }} />
              ) : (
                <div className="placeholder">
                  <Icon name={activeType.icon} className="placeholder-icon" />
                  <p>{error || 'Your QR code will appear here'}</p>
                </div>
              )}
            </div>
          </div>

          {error && svg === '' && payload !== '' && (
            <p className="error-msg">{error}</p>
          )}

          <div className="actions">
            <button className="btn primary" disabled={!svg} onClick={() => downloadPng(1024)}>
              <Icon name="download" className="btn-icon" /> PNG
            </button>
            <button className="btn" disabled={!svg} onClick={downloadSvg}>
              <Icon name="download" className="btn-icon" /> SVG
            </button>
            <button className="btn" disabled={!svg} onClick={copyImage}>
              <Icon name={copied ? 'check' : 'copy'} className="btn-icon" />
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="size-hints">
            <button className="chip" disabled={!svg} onClick={() => downloadPng(512)}>512 px</button>
            <button className="chip" disabled={!svg} onClick={() => downloadPng(1024)}>1024 px</button>
            <button className="chip" disabled={!svg} onClick={() => downloadPng(2048)}>2048 px</button>
          </div>
        </section>
      </main>

      <footer className="footer">
        Generated entirely in your browser — nothing is uploaded or stored.
      </footer>
    </div>
  )
}

function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

function ColorControl({ label, value, onChange, swatches, disabled }) {
  return (
    <div className={`color-control ${disabled ? 'disabled' : ''}`}>
      <span className="field-label">{label}</span>
      <div className="color-row">
        <label className="color-picker">
          <input type="color" value={value} disabled={disabled}
            onChange={(e) => onChange(e.target.value)} />
          <span className="color-value">{value.toUpperCase()}</span>
        </label>
      </div>
      <div className="swatches">
        {swatches.map((c) => (
          <button key={c}
            className={`swatch ${value.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
            style={{ background: c }}
            disabled={disabled}
            aria-label={`Use ${c}`}
            onClick={() => onChange(c)} />
        ))}
      </div>
    </div>
  )
}
