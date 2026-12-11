interface StatsBarProps {
  stats: { total: number; pending: number; approved: number; rejected: number; male: number; female: number }
  isBn: boolean
  isMobile: boolean
}
export function StatsBar({ stats, isBn, isMobile }: StatsBarProps) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(3,1fr)' : 'repeat(6,1fr)', gap: '0.5rem', marginBottom: '0.75rem' }}>
      {[
        { l: isBn ? 'মোট' : 'Total', v: stats.total },
        { l: isBn ? 'অপেক্ষমান' : 'Pending', v: stats.pending },
        { l: isBn ? 'অনুমোদিত' : 'Approved', v: stats.approved },
        { l: isBn ? 'প্রত্যাখ্যাত' : 'Rejected', v: stats.rejected },
        { l: isBn ? 'ছেলে' : 'Male', v: stats.male },
        { l: isBn ? 'মেয়ে' : 'Female', v: stats.female },
      ].map((x) => (
        <div
          key={x.l}
          className="dash-card"
          style={{
            padding: '0.625rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>{x.v}</div>
          <div style={{ fontSize: '0.6875rem', color: 'var(--text-secondary)', marginTop: '0.0625rem' }}>{x.l}</div>
        </div>
      ))}
    </div>
  )
}
