import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import BeanThumb from '../components/BeanThumb'
import DialInHint from '../components/DialInHint'
import Score from '../components/Score'
import ShotChart from '../components/ShotChart'
import { useBeans } from '../hooks/useBeans'
import { useDialInBrews } from '../hooks/useBrews'
import { useSignedUrls } from '../hooks/usePhotos'
import { DEFAULT_TARGET, grinderProfile, roundTo, shotFlow, usualDose } from '../lib/dialIn'
import { drinkInfo } from '../lib/drinkTypes'
import { average, daysSince, parseNumber } from '../lib/format'
import { BEAN_PHOTO_BUCKET, thumbPath } from '../lib/photos'
import { inputClass, labelClass, listClass, pageTitle, secondaryButton, sectionTitle } from '../lib/styles'

// One bean: its details, and how it grinds on each grinder it's been used with, by me or my group (lib/dialIn.ts).
// Editing is a separate page (/beans/:id/edit), like brews.
export default function BeanDetail() {
  const { id } = useParams()
  const beans = useBeans()
  const brews = useDialInBrews()
  const [picked, setPicked] = useState<string | null>(null) // grinder shown in the chart
  // Find a setting: a dose and target time to plan the next shot with. Never saved; empty = default.
  const [plan, setPlan] = useState({ dose: '', time: '' })
  const bean = beans.data?.find((b) => b.id === id)
  const photoPath = bean?.photo_path ? thumbPath(bean.photo_path) : null
  const photo = useSignedUrls(photoPath ? [photoPath] : [], BEAN_PHOTO_BUCKET)

  if (beans.isLoading || brews.isLoading) return <p className="text-muted">Loading bean…</p>
  if (!bean) return <p className="text-muted">This bean doesn't exist.</p>
  const all = brews.data ?? []

  // "Ethiopia, washed": a plain phrase instead of dot-separated fragments, as in the bean list.
  const details = [bean.origin, bean.process?.toLowerCase()].filter(Boolean).join(', ')
  const days = bean.roast_date ? daysSince(bean.roast_date) : null

  // Every rated brew of this bean counts, whatever the drink, mine and my group's. Unrated ones are skipped.
  const rating = average(all.flatMap((b) => (b.bean_id === bean.id && b.rating_overall !== null ? [b.rating_overall] : [])))

  // Espresso shots with this bean (mine and my group's), newest first. Filter brews take minutes,
  // so they'd squash the time axis.
  const shots = all.filter(
    (b) => b.bean_id === bean.id && b.grinder_id && b.grind_setting != null && b.time_s && drinkInfo(b.drink_type).category === 'espresso',
  )
  // Find a setting works from flow, so its default dose comes from the shots that have a yield.
  const dose = usualDose(shots.filter((b) => shotFlow(b) != null))

  // One entry per grinder, the most recently used first. The shots are shown exactly as logged;
  // the profile only tells which way the dial goes and how precisely it's logged.
  const grinderIds = [...new Set(shots.map((b) => b.grinder_id!))]
  const grinders = grinderIds.map((grinderId) => {
    const own = shots.filter((b) => b.grinder_id === grinderId)
    const profile = grinderProfile(all, grinderId, dose ?? 18)
    return {
      id: grinderId,
      name: own[0].grinder?.name ?? 'Unknown grinder',
      coarserIsHigher: profile.slope ? profile.slope > 0 : null,
      precision: profile.precision,
      shots: own.map((b) => ({ setting: b.grind_setting!, time: b.time_s!, dose: b.dose_g })),
    }
  })
  const selected = grinders.find((g) => g.id === picked) ?? grinders[0]

  return (
    <article className="flex flex-col gap-6">
      <div className="flex items-start gap-4">
        <BeanThumb url={photo.data?.[photoPath ?? '']} level={bean.roast_level} className="size-20 rounded-xl" />
        <div className="min-w-0 flex-1">
          <h1 className={pageTitle}>{bean.name}</h1>
          {bean.roaster && <p className="text-muted">{bean.roaster}</p>}
          {(details || bean.archived) && (
            <p className="text-sm text-muted">
              {details}
              {bean.archived && (details ? ', finished' : 'Finished')}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-3">
          {days !== null && (
            <p className="flex flex-col items-end">
              <span className="num text-3xl leading-none">{days}</span>
              <span className="text-xs text-muted">days off roast</span>
            </p>
          )}
          {rating !== null && (
            <p className="flex flex-col items-end gap-1">
              <Score value={roundTo(rating, 1)} />
              <span className="text-xs text-muted">average rating</span>
            </p>
          )}
        </div>
      </div>

      {bean.notes && <p className="whitespace-pre-line">{bean.notes}</p>}

      {/* Readable because a brew uses it, but another group's: RLS blocks edits, so no button. */}
      {bean.in_my_list && <Link to={`/beans/${bean.id}/edit`} className={`${secondaryButton} self-start`}>Edit</Link>}

      {selected && (
        <section className="flex flex-col gap-3 border-t border-line pt-5">
          <div>
            <h2 className={sectionTitle}>Grind profile</h2>
            <p className="text-sm text-muted">Brew time at each grind setting.</p>
          </div>
          {/* key: a new grinder gets a fresh chart, so no label from the last one stays open. */}
          <ShotChart key={selected.id} shots={selected.shots} coarserIsHigher={selected.coarserIsHigher} precision={selected.precision} />

          <ul className={listClass}>
            {grinders.map((g) => (
              <li key={g.id}>
                {/* The rows pick which grinder the chart shows. */}
                <button onClick={() => setPicked(g.id)} aria-pressed={g.id === selected.id} className="flex min-h-11 w-full items-center gap-3 py-1 text-left">
                  <span className={`size-2 shrink-0 rounded-full ${g.id === selected.id ? 'bg-crema' : 'bg-muted opacity-35'}`} />
                  <span className={`flex-1 ${g.id === selected.id ? 'font-semibold' : ''}`}>{g.name}</span>
                  <span className="text-sm text-muted">{g.shots.length} {g.shots.length === 1 ? 'shot' : 'shots'}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* The same hint as in Log brew, for the grinder picked above, with my own dose and time. */}
      {selected && dose && (
        <section className="flex flex-col gap-3 border-t border-line pt-5">
          <h2 className={sectionTitle}>Find a setting</h2>
          <div className="grid grid-cols-2 gap-3">
            <PlanField id="plan-dose" label="Dose (g)" value={plan.dose} max={PLAN_LIMITS.dose} placeholder={String(dose)} onChange={(v) => setPlan((p) => ({ ...p, dose: v }))} />
            <PlanField id="plan-time" label="Time (s)" value={plan.time} max={PLAN_LIMITS.time} placeholder={String(DEFAULT_TARGET.time_s)} onChange={(v) => setPlan((p) => ({ ...p, time: v }))} />
          </div>
          <DialInHint beanId={bean.id} grinderId={selected.id} dose={parseNumber(plan.dose) || dose} time={parseNumber(plan.time)} setting={null} />
        </section>
      )}
    </article>
  )
}

// The most the Find a setting fields accept. Beyond these the answer is all model and no measurement.
const PLAN_LIMITS = { dose: 40, time: 120 }

// One small number input. Typing past max sets it to max, so the field shows what's used.
// The placeholder shows the default that an empty field falls back to.
function PlanField(props: { id: string; label: string; value: string; max: number; placeholder: string; onChange: (value: string) => void }) {
  function change(e: { target: { value: string } }) {
    const n = parseNumber(e.target.value)
    props.onChange(n && n > props.max ? String(props.max) : e.target.value)
  }
  return (
    <div>
      <label className={labelClass} htmlFor={props.id}>{props.label}</label>
      <input id={props.id} inputMode="decimal" value={props.value} onChange={change} placeholder={props.placeholder} className={`${inputClass} num text-xl`} />
    </div>
  )
}
