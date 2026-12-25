import React from 'react'
import { PortalModalShell } from '@/components/shared/PortalModalShell'

interface Props {
  open: boolean
  title: string
  icon: React.ReactNode
  iconBgClass?: string
  titleId: string
  onClose: () => void
  closeLabel: string
  children: React.ReactNode
}

/**
 * Portal modal shell tailored for Super Admin SMS distribution workflows.
 */
export const SmsModalShell = React.memo(function SmsModalShell({
  open,
  title,
  icon,
  iconBgClass = 'bg-cyan-500/10 text-cyan-500',
  titleId,
  onClose,
  closeLabel,
  children,
}: Props) {
  return (
    <PortalModalShell
      open={open}
      title={title}
      icon={icon}
      iconBgClass={iconBgClass}
      titleId={titleId}
      onClose={onClose}
      closeLabel={closeLabel}
      maxWidthClass="max-w-lg"
      panelClassName="rounded-3xl"
    >
      {children}
    </PortalModalShell>
  )
})
