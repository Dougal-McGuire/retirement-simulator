import { formatSimulationRate } from '@/lib/format/simulationRate'
import { Text, View } from '@react-pdf/renderer'
import type { ReportContent } from '@/lib/pdf-generator/reportTypes'
import { reportCoverage } from '@/lib/pdf-generator/insights/spendingCoverage'
import { styles, tokens } from '../styles'

/** Counts remain readable in monochrome and when a bar is too short to see. */
export function SpendingCoverage({ content }: { content: ReportContent }) {
  const panel = reportCoverage({
    details: content.projections.shortfallDetails,
    minimum: content.assumptions.lifestyleFloorMonthlyReal,
    runs: content.simulation.effectiveRuns,
    endAge: content.profile.person.horizonAge,
    locale: content.locale,
  })
  if (!panel) return null
  const body = { fontSize: tokens.fontSize.sm, color: tokens.colors.ink[700], lineHeight: 1.35 }
  return (
    <View style={{ marginTop: 16 }} wrap={false}>
      <Text style={[styles.cardTitle, { marginBottom: 8 }]}>{panel.title}</Text>
      {panel.rows.map(({ label, count, fraction }) => (
        <View key={label} style={{ marginBottom: 8 }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'baseline',
            }}
          >
            <Text
              style={{
                fontSize: tokens.fontSize.sm,
                color: tokens.colors.ink[800],
                flexShrink: 1,
                marginRight: 6,
              }}
            >
              {label}
            </Text>
            <Text
              style={{
                fontSize: tokens.fontSize.base,
                fontWeight: 600,
                color: tokens.colors.accent[800],
              }}
            >
              {count} · {formatSimulationRate(fraction * 100, content.locale)}
            </Text>
          </View>
          <View style={{ backgroundColor: tokens.colors.ink[150], height: 4, marginTop: 3 }}>
            {fraction > 0 && (
              <View
                style={{
                  backgroundColor: tokens.colors.accent[600],
                  height: 4,
                  width: `${fraction * 100}%`,
                }}
              />
            )}
          </View>
        </View>
      ))}
      {panel.reference && <Text style={[body, { marginBottom: 4 }]}>{panel.reference}</Text>}
      <Text style={body}>{panel.note}</Text>
      {panel.duration && (
        <View
          style={{
            marginTop: 6,
            paddingTop: 6,
            borderTopWidth: 0.6,
            borderTopColor: tokens.colors.ink[200],
            flexDirection: 'row',
            justifyContent: 'space-between',
          }}
        >
          <Text style={body}>{panel.duration.label}</Text>
          <Text style={[body, { fontWeight: 600 }]}>{panel.duration.value}</Text>
        </View>
      )}
      {panel.gap && <Text style={[body, { marginTop: 4 }]}>{panel.gap}</Text>}
    </View>
  )
}
