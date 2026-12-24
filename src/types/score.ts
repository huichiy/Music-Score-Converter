export interface ChordNote {
  degree: number
  octave: number
  accidental: '#' | 'b' | ''
}

export type Articulation = 'accent' | 'staccato' | 'tenuto' | 'marcato' | 'fermata' | ''

/** 笛子装饰音. Spellings, order and which notes take which: `src/lib/ornaments.ts` */
export type Ornament = 'trill' | 'dieyin' | 'dayin' | 'mordent' | 'flutter' | 'slideUp' | 'slideDown'
  | 'runUp' | 'runDown' | 'duoyin' | 'zengyin' | 'feizhi' | 'tongueT' | 'tongueK' | 'tongueTK' | 'harmonic' | 'breath'

export interface GraceNote {
  degree: number
  octave: number
  accidental: '#' | 'b' | ''
}

export interface NoteObject {
  degree: number          // 1–7; 0 = rest, or an unpitched hit (percussion, drawn X) when `rest` is false
  octave: number
  type: 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd'
  dot: boolean
  tie: boolean
  rest: boolean
  accidental: '#' | 'b' | ''
  slurStart: boolean
  slurStop: boolean
  chordNotes?: ChordNote[]
  articulation?: Articulation
  graceNote?: GraceNote | null
  ornaments?: Ornament[]  // in the table's order, one of each; absent (never []) when there are none
  tuplet?: number
  tupletLen?: number      // on a tuplet group's FIRST note, when the group isn't `tuplet` notes long: how many it has (quarter + eighth triplet = 2)
}

/** Percussion hit with no pitch (MusicXML <unpitched>): written X in Jianpu, has a length but no degree. */
export function isUnpitched(n: NoteObject): boolean {
  return !n.rest && !n.tie && n.degree === 0
}

export interface MeasureArray extends Array<NoteObject> {
  _repeatStart?: boolean
  _repeatEnd?: boolean
  _directions?: string[] // Fine / D.C. / D.S. / Segno / To Coda / Coda (or free text), in reading order, one of each kind (`addDirections`)
  _dynamic?: string
  _wedge?: 'cresc' | 'dim' | null
  _volta?: number
  _timeSig?: string
  _key?: string          // mid-piece key change: degrees from this measure on are relative to this key, e.g. 'D'
  _tempo?: number        // tempo change: quarter notes a minute from this measure on; only where it changes, never on the first bar (the header has that one)
  _octaveShift?: number  // full score, transposing parts: semitones (whole octaves) this bar sounds off its digits, where the written key alone says otherwise (`keepRegister`)
  _pickup?: boolean      // 弱起: an incomplete first measure, drawn but not counted in the measure numbers
  _lineBreak?: true      // this bar is the first of a new line (a blank line in the text editor); never on the first bar
  _doubleBar?: true      // this bar ends with a thin double line (a bare `||`); ignored on the last bar and beside `_repeatEnd`
}

export interface MultiRestBlock {
  _multiRest: number
  _lineBreak?: true      // the block is the first of a new line, as on a MeasureArray
  _doubleBar?: true      // the block ends with a thin double line, as on a MeasureArray
}

export type Measure = MeasureArray | MultiRestBlock

export function isMeasureArray(m: Measure): m is MeasureArray {
  return Array.isArray(m)
}

export function isMultiRest(m: Measure): m is MultiRestBlock {
  return !Array.isArray(m) && '_multiRest' in m
}
