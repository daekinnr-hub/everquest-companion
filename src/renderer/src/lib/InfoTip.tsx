import type { JSX, ReactNode } from 'react'
import { Box } from '@mui/material'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import { Tooltip } from './Tooltip'

/**
 * THE INFO ICON: a small (i) whose hover holds the sentence a toolbar would otherwise print (owner, 2026-12-13, the
 * Best in slot top: "clean up the top part so it uses less words"; WORKFLOW.md "Screen text is short": detail goes
 * behind a tooltip or an info icon). `title` may be lines (a ReactNode); `label` is the same words as plain text for
 * a screen reader and the specs (`aria-label`). Focusable, so a keyboard reaches the hover too.
 */
export default function InfoTip({ title, label, testId }: { title: ReactNode; label: string; testId?: string }): JSX.Element {
  return (
    <Tooltip title={title}>
      <Box
        component="span"
        tabIndex={0}
        role="img"
        aria-label={label}
        data-testid={testId}
        sx={{ display: 'inline-flex', alignItems: 'center', color: 'text.secondary', flexShrink: 0 }}
      >
        <InfoOutlinedIcon sx={{ fontSize: 16 }} />
      </Box>
    </Tooltip>
  )
}
