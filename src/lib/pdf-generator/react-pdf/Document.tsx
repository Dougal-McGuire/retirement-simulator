import React from 'react'
import { Document, Page, View, Text } from '@react-pdf/renderer'
import type { Style } from '@react-pdf/types'
import { styles, tokens } from './styles'

interface ReportDocumentProps {
  children: React.ReactNode
  title?: string
  author?: string
  subject?: string
}

export function ReportDocument({
  children,
  title = 'Retirement Plan Report',
  author = 'Retirement Simulator',
  subject = 'Monte Carlo Retirement Analysis',
}: ReportDocumentProps) {
  return (
    <Document
      title={title}
      author={author}
      subject={subject}
      creator="Retirement Simulator"
      producer="@react-pdf/renderer"
    >
      {children}
    </Document>
  )
}

interface ReportPageProps {
  children: React.ReactNode
  header?: {
    brand?: string
    left?: string
    right?: string
  }
  footer?: {
    left?: string
    center?: string
    showPageNumber?: boolean
    pageLabel?: string
    pageOfLabel?: string
  }
  pageStyle?: 'default' | 'cover'
  style?: Style | Style[]
}

export function ReportPage({
  children,
  header,
  footer,
  pageStyle = 'default',
  style,
}: ReportPageProps) {
  const basePageStyle = pageStyle === 'cover' ? styles.pageCover : styles.page
  const pageStyles = style ? [basePageStyle, style].flat() : basePageStyle

  return (
    <Page size="A4" style={pageStyles}>
      {pageStyle !== 'cover' && header && (
        <View style={styles.header} fixed>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 5.5,
                height: 5.5,
                backgroundColor: tokens.colors.accent[600],
                marginRight: 5,
              }}
            />
            <Text style={styles.headerBrand}>{header.brand ?? header.left ?? ''}</Text>
          </View>
          <Text style={styles.headerMeta}>{header.right || ''}</Text>
        </View>
      )}

      {children}

      {pageStyle !== 'cover' && footer && (
        <View style={styles.footer} fixed>
          <Text style={[styles.footerText, { flex: 1.24 }]}>{footer.left || ''}</Text>
          <Text style={[styles.footerText, { flex: 1, textAlign: 'center' }]}>
            {footer.center || ''}
          </Text>
          {footer.showPageNumber ? (
            <Text
              style={[styles.pageNumber, { flex: 0.76 }]}
              render={({ pageNumber, totalPages }) =>
                `${footer.pageLabel ?? 'Page'} ${pageNumber} ${footer.pageOfLabel ?? 'of'} ${totalPages}`
              }
            />
          ) : (
            <Text style={[styles.footerText, { flex: 1 }]} />
          )}
        </View>
      )}
    </Page>
  )
}

export { Document, Page }
