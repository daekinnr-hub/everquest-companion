import type { JSX } from 'react'
import { Button, Checkbox, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControlLabel, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import type { GuideJourneyState } from './useGuideJourney'
import { useJourneyRestart } from './useJourneyRestart'
import { formatDate, formatDateTime } from '../../../lib/formatDate'
import { GameCommand } from '../../../lib/GameCommand'
import type { GuideJourney } from '@shared/guideJourney'

/** The run's trio, and when it is carried from the last stretch that named all three, when that was
 *  and how to confirm it (owner, 2026-12-06: "ask them to do /who or use the last indication"). */
function RunTrio({ run }: { run: GuideJourney }): JSX.Element {
  const trio = run.classes.join(' / ')
  if (run.lastSeen === undefined) return <>{trio}</>
  return <span data-testid="guide-run-last-seen">{trio} (last seen {formatDate(run.lastSeen)}; type <GameCommand cmd="/who" /> to confirm)</span>
}

/** "Current trio & journey": one checkbox, one Start run, and the time the cells show. */
export default function GuideJourneyControls({ journey }: { journey: GuideJourneyState }): JSX.Element {
  const { run } = journey
  const restart = useJourneyRestart(journey.identity, run?.startTs ?? null, journey.start)
  return (
    <Stack spacing={0.5} data-testid="guide-journey">
      <Stack direction="row" useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
        <FormControlLabel label="Current trio & journey" control={<Checkbox
          checked={journey.enabled}
          onChange={(_event, checked) => { journey.setEnabled(checked) }}
          slotProps={{ input: { 'aria-label': 'Current trio & journey' } }}
        />} />
        <Button size="small" variant="outlined" disabled={run === null} onClick={restart.request} data-testid="guide-start-run">Start run</Button>
      </Stack>
      {!journey.enabled ? null : run === null ? (
        // the app's standard ask (NewAtLevelPanel's words): a /who on yourself, or a Profile correction
        <Typography variant="body2" color="text.secondary" data-testid="guide-run-unknown">
          Your class loadout isn&apos;t known yet - a <GameCommand cmd="/who" /> on yourself, or a correction on the Profile tab, and Start run turns on.
        </Typography>
      ) : (
        <Typography variant="body2" color="text.secondary" data-testid="guide-run-start">
          <RunTrio run={run} />: {run.startTs === null ? 'No recorded level-up found for this run. Start run to track from now.' :
            `${run.source === 'manual' ? 'Started' : 'Recorded'} from ${formatDateTime(run.startTs)}${run.startLevel === null ? '' : ` at level ${String(run.startLevel)}`}.`}
        </Typography>
      )}
      {journey.enabled && <ToggleButtonGroup size="small" exclusive value={journey.timeMode}
        aria-label="Run time display" sx={{ alignSelf: 'flex-start' }}
        onChange={(_e, mode: 'active' | 'real' | null) => { if (mode !== null) journey.setTimeMode(mode) }}>
        <ToggleButton value="active">Active time</ToggleButton>
        <ToggleButton value="real">Real time</ToggleButton>
      </ToggleButtonGroup>}
      {journey.enabled && <Typography variant="caption" color="text.secondary">
        Guide results are limited to this run. Other filters still apply. Rates always use active time.
        {journey.timeMode === 'real' ? ' Real time includes pauses in each zone, excludes recorded offline gaps, and ends at the latest log timestamp.' : ' Active time counts gaps of up to 10 minutes between kills or local XP.'}
      </Typography>}
      <Dialog open={restart.confirming} onClose={restart.cancel} aria-labelledby="guide-restart-title">
        <DialogTitle id="guide-restart-title">Start this run over from now?</DialogTitle>
        <DialogContent><DialogContentText>
          This replaces the current run&apos;s start time for {run?.classes.join(' / ')}. Your log history stays intact.
        </DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={restart.cancel}>Cancel</Button>
          <Button onClick={restart.confirm} variant="contained" data-testid="guide-confirm-restart">Start over from now</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  )
}
