import { useState } from 'react'
import { useScoreStore } from '@/store/scoreStore'
import type { NoteObject, Ornament } from '@/types/score'
import { offeredOrnaments } from '@/lib/editor'
import { ORNAMENTS, withOrnament } from '@/lib/ornaments'
import { useBackdropClose } from '@/hooks/useBackdropClose'
import { useT } from '@/hooks/useT'

interface EditNotePopupProps {
  onConfirm: (m: number, n: number, updated: Partial<NoteObject>) => void
  onClose: () => void
}

const DEGREES = [1, 2, 3, 4, 5, 6, 7]

// The card starts from its note's values, so each note gets a card of its own (the key): kept
// between notes, it showed the last note's values for one frame
export default function EditNotePopup(props: EditNotePopupProps) {
  const popupNote = useScoreStore((s) => s.popupNote)
  return popupNote && <NoteCard key={`${popupNote.p}-${popupNote.rest}-${popupNote.m}-${popupNote.n}`} popupNote={popupNote} {...props} />
}

function NoteCard({ popupNote, onConfirm, onClose }: EditNotePopupProps & { popupNote: { m: number; n: number; p?: number; rest?: boolean; note: NoteObject } }) {
  const t = useT()
  // Close only when the press began on the backdrop: dragging inside the card (a select,
  // a text selection) and releasing outside used to dismiss it
  const backdrop = useBackdropClose(onClose)

  // In the full score: whose note it is
  const partName = useScoreStore((s) => (popupNote.p === undefined ? '' : s.partNames[popupNote.p]))

  const n = popupNote.note
  // A rest has degree 0, which isn't a pitch: seed 1 so un-ticking 休止符 yields a real note
  const [degree, setDegree] = useState(n.rest ? 1 : n.degree)
  const [octave, setOctave] = useState(n.octave)
  const [type, setType] = useState(n.type)
  const [dot, setDot] = useState(n.dot)
  const [accidental, setAccidental] = useState(n.accidental)
  const [isRest, setIsRest] = useState(n.rest)
  const [ornaments, setOrnaments] = useState<Ornament[]>(n.ornaments ?? [])

  const updated: Partial<NoteObject> = {
    degree: isRest ? 0 : degree,
    octave,
    type,
    dot,
    accidental: isRest ? '' : accidental,
    rest: isRest,
  }
  // Follows the edits: a rest takes only the breath, a held note none. A choice that is not
  // offered now stays ticked unseen (un-tick 休止符 and it is back) but is not sent
  const offered = offeredOrnaments(n, updated)

  const handleConfirm = () => {
    onConfirm(popupNote.m, popupNote.n, { ...updated, ornaments: ornaments.filter((o) => offered.includes(o)) })
  }

  const overlayStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.6)',
    zIndex: 50,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }

  const cardStyle: React.CSSProperties = {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: '16px',
    padding: '24px 24px 0',
    width: '320px',
    maxHeight: 'calc(100% - 32px)',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  }

  const labelStyle: React.CSSProperties = {
    fontSize: '11px',
    fontWeight: 600,
    color: 'var(--color-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    display: 'block',
    marginBottom: '6px',
  }

  const selectStyle: React.CSSProperties = {
    width: '100%',
    background: 'var(--color-surface-2)',
    border: '1px solid var(--color-border)',
    color: 'var(--color-foreground)',
    borderRadius: '8px',
    padding: '6px 10px',
    fontSize: '13px',
    outline: 'none',
    cursor: 'pointer',
  }

  return (
    <div style={overlayStyle} {...backdrop}>
      <div style={cardStyle} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontWeight: 700, fontSize: '15px' }}>{t('编辑音符')}{partName && ` · ${partName}`}</div>

        {/* Rest toggle */}
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
          <input
            type="checkbox"
            checked={isRest}
            onChange={(e) => setIsRest(e.target.checked)}
            style={{ accentColor: 'var(--color-accent)', width: '14px', height: '14px' }}
          />
          {t('休止符')}
        </label>

        {!isRest && (
          <>
            {/* Degree */}
            <div>
              <span style={labelStyle}>{t('音级')}</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                {DEGREES.map((d) => (
                  <button
                    key={d}
                    onClick={() => setDegree(d)}
                    style={{
                      flex: 1,
                      padding: '6px 0',
                      borderRadius: '6px',
                      border: `1px solid ${degree === d ? 'var(--color-accent)' : 'var(--color-border)'}`,
                      background: degree === d ? 'var(--color-accent)' : 'var(--color-surface-2)',
                      color: degree === d ? '#fff' : 'var(--color-foreground)',
                      fontSize: '13px',
                      cursor: 'pointer',
                      fontWeight: degree === d ? 700 : 400,
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            {/* Octave */}
            <div>
              <span style={labelStyle}>{t('八度')}</span>
              {/* ±3 so low parts (大提琴 / 革胡 / 大阮) are reachable — they sit
                  three octaves below the tonic often enough to matter */}
              <div style={{ display: 'flex', gap: '4px' }}>
                {([-3, -2, -1, 0, 1, 2, 3] as const).map((o) => (
                  <button
                    key={o}
                    onClick={() => setOctave(o)}
                    style={{
                      flex: 1,
                      padding: '6px 0',
                      borderRadius: '6px',
                      border: `1px solid ${octave === o ? 'var(--color-accent)' : 'var(--color-border)'}`,
                      background: octave === o ? 'var(--color-accent)' : 'var(--color-surface-2)',
                      color: octave === o ? '#fff' : 'var(--color-foreground)',
                      fontSize: '11px',
                      cursor: 'pointer',
                    }}
                  >
                    {o > 0 ? `+${o}` : o}
                  </button>
                ))}
              </div>
            </div>

            {/* Accidental */}
            <div>
              <span style={labelStyle}>{t('升降号')}</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                {(['#', '', 'b'] as const).map((a) => (
                  <button
                    key={a || 'nat'}
                    onClick={() => setAccidental(a)}
                    style={{
                      flex: 1,
                      padding: '6px 0',
                      borderRadius: '6px',
                      border: `1px solid ${accidental === a ? 'var(--color-accent)' : 'var(--color-border)'}`,
                      background: accidental === a ? 'var(--color-accent)' : 'var(--color-surface-2)',
                      color: accidental === a ? '#fff' : 'var(--color-foreground)',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {a === '#' ? '♯' : a === 'b' ? '♭' : '♮'}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Note type */}
        <div>
          <span style={labelStyle}>{t('时值')}</span>
          <select value={type} onChange={(e) => setType(e.target.value as NoteObject['type'])} style={selectStyle}>
            <option value="whole">{t('全音符')}</option>
            <option value="half">{t('二分音符')}</option>
            <option value="quarter">{t('四分音符')}</option>
            <option value="eighth">{t('八分音符')}</option>
            <option value="16th">{t('十六分音符')}</option>
            <option value="32nd">{t('三十二分音符')}</option>
          </select>
        </div>

        {/* Dot */}
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
          <input
            type="checkbox"
            checked={dot}
            onChange={(e) => setDot(e.target.checked)}
            style={{ accentColor: 'var(--color-accent)', width: '14px', height: '14px' }}
          />
          {t('附点')}
        </label>

        {/* 装饰音 */}
        {offered.length > 0 && (
          <div>
            <span style={labelStyle}>{t('装饰音')}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
              {ORNAMENTS.filter((o) => offered.includes(o.id)).map(({ id, name }) => {
                const on = ornaments.includes(id)
                return (
                  <button
                    key={id}
                    aria-pressed={on}
                    onClick={() => setOrnaments(on ? ornaments.filter((o) => o !== id) : withOrnament(ornaments, id))}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '6px',
                      border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`,
                      background: on ? 'var(--color-accent)' : 'var(--color-surface-2)',
                      color: on ? '#fff' : 'var(--color-foreground)',
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    {t(name)}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Actions: stuck to the card's bottom, so a short screen never hides them */}
        <div style={{ display: 'flex', gap: '8px', position: 'sticky', bottom: 0, background: 'var(--color-surface)', padding: '8px 0 24px', marginTop: '-8px' }}>
          <button
            onClick={handleConfirm}
            style={{
              flex: 1,
              padding: '8px',
              borderRadius: '8px',
              background: 'var(--color-accent)',
              color: '#fff',
              border: 'none',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {t('确认')}
          </button>
          <button
            onClick={onClose}
            style={{
              flex: 1,
              padding: '8px',
              borderRadius: '8px',
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-muted)',
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            {t('取消')}
          </button>
        </div>
      </div>
    </div>
  )
}
