# Accessibility

Target: WCAG 2.1 AA, in German and English, light and dark colour schemes, from 320 px phones to wide desktops.

## What the app does

- **Skip links** (`src/components/navigation/SkipLinks.tsx`) and a correct `<html lang>` per locale.
- **Workspace navigation** marks the active link with `aria-current` and focuses the heading when changing sections. F6 moves between the active section and the inputs. It leaves open dialogs in control of focus.
- **Folding the inputs** leaves focus on the same button. F6 opens hidden inputs. Following an edit link and pressing Escape returns to the link and restores a folded desktop pane. Save brings an invalid expense back into view for correction.
- **Corrections** stay linked to their input. A button with a 44 px target and an accessible name restores the previous value. Escape restores it from the keyboard. Opening Inputs keeps focus on a field the user already chose. Saving or exporting reveals an outstanding error and moves focus to the field, including from a folded group or the phone menu.
- **Exact values** above the retirement age, market and withdrawal sliders have named number or decimal inputs. Enter accepts an edit. Escape cancels it without closing Inputs. Rejected values have a linked alert with the permitted range or precision and the current value. The field and correction stay in view together on short screens.
- **Leaving setup** with an invalid number opens a table of entered and previous values. The same choice appears when switching languages. Escape or the first action returns to the first field that needs a correction. The restore button beside each error names the value it will use.
- **Age fields** in setup, Inputs and one-time income expose a spinbutton with a numeric keyboard. Up and Down step by a year. Punctuation and exponents remain visible for correction, and the spinbutton reports the rejected text to assistive technology.
- **Euro inputs** keep the caret next to the digit being edited when thousands separators move. In the budget comparison, the field describes the amount behind the table while an edit is pending. Enter tests the entry. Escape or the reset button restores the last test. A second reset returns to the plan amount.
- **Percentage inputs** for savings growth, bonds and taxes include the unit in their accessible description. Use a comma or decimal point and an optional percent sign. A mix of separators is rejected and the previous value remains available.
- **Changing the sign** of an opening gain, savings rate, bond return, payment growth rate or yearly spending cut works with the ± button, including on decimal keyboards without a minus key. The button names the field, returns focus to it and keeps selected digits selected. Recurring payments include the one-year growth example in the rate’s accessible description.
- **Input sliders** announce the current value and any help text. In setup, the field between the step buttons also accepts a precise age, rate or path count. In the workspace, changed sliders also announce the saved value. The next button restores it and returns focus to the thumb. Rotating the screen keeps the focused slider in view. Incompatible dates or an unfinished expense open the review first. On phones, Undo and Close stay in the Inputs header so the next field remains accessible.
- **Asset ranges** have pressed buttons for the middle 80% and 60% of balances. The chart slider reads both ends of the selected range at the chosen age. Checking saved amounts in the table keeps the selected range.
- **Expanded charts** move focus to the return button in a named dialog. Tab stays in the chart. Escape closes the chart options first, then returns focus to the expand button in the plan. The cash flow link takes you directly to the selected year.
- **Loading a view** leaves the section or tab controls available and announces progress to screen readers. A failed view offers its own retry. Choosing a different view while waiting keeps the current year and draft.
- **Spending by age** follows the plan comparison's chart slider and table. The two age shortcuts select the first and last shared retirement years. Opening the definitions keeps the button visible. Escape closes them while the button has focus.
- **Compare plans** keeps the plan names above the values when scrolling the assumptions. Each heading includes an edit button with the plan name. Shift+Tab from the first edit button brings the differences filter back into view. On a narrow screen, each row label sits above the plan columns.
- **Changes to the results** are buttons with the figure and direction in their names. The comparison names both the saved and draft values and keeps their age ranges visible as you scroll. Arrow keys switch euro units. Escape returns focus to the figure, including after opening the review from the comparison.
- **Calculation failures** are announced where the result appears. Retry keeps focus in the result area or returns it to the heading of the affected Impact list. A failed calculation stops the progress messages and hides outdated suggestions.
- **Impact** shows a signed value and the resulting figure for each bar. The buttons for uncertain items include their name, amount and dates. A separate switch changes whether the plan counts the item. The first ranking reserves space until each touch target has its final position. Switches stay in place as results update. Updated comparisons hide stale values. Each group announces an interruption once. Retrying brings the group heading into view and returns focus to it.
- **Try together** opens from the Impact heading. Use Space to toggle a change. Each checkbox includes the proposed values or the reason it is unavailable. The comparison announces the new figures and keeps Apply and Save unavailable while it updates. Escape returns focus to the button that opened the dialog.
- **Pending spending changes** show the entered payment and its new amount or explain when it stays the same. Escape returns to the button. Keep editing opens the item. An invalid entry goes straight to its first error, even with Inputs folded.
- **Funding gaps** opens below the pinned results. The slider announces the selected age, first gaps that year and total paths affected so far. Arrow keys move one year, Page Up and Page Down move five, Home and End reach the limits. A native age picker, step buttons and links to the earliest and most frequent first gaps also support touch.
- **Spending corridor** follows the chosen retirement year across assets and cash flow. Tap an age, use the native year picker or move the slider with arrows, Page Up, Page Down, Home or End. The table opens on that year, with sticky age buttons and one keyboard stop among the rows. The chart menu provides two range controls and a choice of scales. Text readouts include all amounts and the withdrawal rate.
- **Test budget with 5 rules** from spending coverage or gap details focuses the monthly amount. If you navigate elsewhere while the comparison loads, focus stays where you moved it.
- **Budget percentages** open the counts for that rule. The table has row and column headings. Use the strategy picker to compare the same target, Escape to return to the percentage, or “Test budget” to focus the amount field with your pending entry intact.
- **Sort withdrawal rules** with Enter or Space on a numeric column heading. A second press reverses the order and a third restores the initial order. The first header contains a native select with all available metrics and directions, including figures beneath each rule on a phone. Choosing one of those metrics reveals its values. Only the sorted column has `aria-sort`, once the measurements are ready.
- **Chart previews** follow a moving mouse. Scrolling returns to the chosen year. A touch or keyboard selection stays in place if a browser repeats the last mouse position when the page shifts.
- **Withdrawal comparisons** share one keyboard slider across five spending charts. Arrow keys move one year, Page Up and Page Down move five, and Home and End go to the first and last year. The slider announces the selected age and all five monthly medians. Opening an alternative’s success rate or monthly spending gives a two-rule comparison. The selected measure appears first. Escape returns focus to that value, even if changing the age moved the row. Its slider reads both spending amounts and the signed difference at the selected percentile. The age labels are direct tap targets.
- **Retirement age comparison** has a native age selector and a keyboard slider that announces age, calendar year, success rate, path count and monthly spending limit. The table link focuses the selected rate. Tab reaches the action for that age. Activating a rate returns focus to the selector. The separate Apply action updates the draft and offers Undo. Saving an alternative opens a named copy dialog and returns focus to the save button.
- **Edit test** focuses the monthly budget. Each field describes its effect or shows a linked correction. Up and Down step by one, and Escape restores the value on focus. Compare returns to the first invalid field with its label and message in view.
- **Edit panel** (`src/components/workspace/edit/EditPanel.tsx`) opens beside the canvas on wide screens. On phones, the canvas is inert while Inputs is open. The four section links and the Inputs toggle stay available in the bottom bar. Escape closes the current layer.
- **Cash flow by year** keeps the focused year and chosen column in view when the tablet rotates, including when the diagram above the table changes height.
- **Cash-flow Sankey**: one tab stop, arrow keys between nodes, Enter opens and closes a group; nodes carry accessible names with their amounts.
- **Keyboard** shortcuts include Cmd/Ctrl+S to save the working copy and Cmd/Ctrl+Z to undo the most recent action outside a text field. After removing a change, focus stays on its neighbour even if you immediately undo the removal. Escape closes one dialog or menu at a time.
- **Colour**: interface tokens in `src/app/interface.css` for both schemes (System/Light/Dark switch); the PDF report is always light.
- **Forms**: labelled inputs with linked help text; out-of-range values stay on screen with an explanation instead of being clamped silently.

## What is tested

| Check | Where |
| --- | --- |
| axe-core (WCAG 2.0/2.1 A and AA rules) on the edit panel and the levers group, at 1366 px and 390 px, light and dark | `tests/flow-switches.spec.ts` ("accessibility"), runs in every E2E run (`axe-core` devDependency) |
| Contrast of the text and graphic token pairs in both schemes | `src/lib/__tests__/contrast.test.ts` (Jest) |
| Keeping the saved line during repeated edits, retrying from the chart or the review and restoring focus | `tests/plan-results.spec.ts` |
| Missing and stale results, touch retry in landscape and focus after keyboard retry | `tests/failed-results.spec.ts` |
| Impact units, signed bars, touch targets and button names | `tests/flow-switches.spec.ts`, `src/components/workspace/levers/__tests__/useLeverMeasurements.test.ts` |
| Reviewing individual expenses by keyboard and touch, including limited periods and changes after rounding | `tests/spending-preview.spec.ts`, `src/lib/insights/__tests__/expenseChanges.test.ts` |
| Choosing individual expenses by keyboard and touch, clearing the selection, applying and undoing a partial change | `tests/spending-choices.spec.ts` |
| Trying an earlier or later retirement age alongside other choices | `tests/trial-age.spec.ts` |
| Exact annual and monthly savings, invalid entries and cancelling a trial | `tests/trial-savings.spec.ts` |
| Comparing annual budget coverage across a trial with the original amount, changed budget or no target | `tests/trial-budget.spec.ts` |
| Changing a trial percentage, protecting expenses, applying and saving a copy | `tests/trial-reduction.spec.ts` |
| Keyboard and touch selection, pending results, retry, saving a combination and Undo | `tests/combined-impact.spec.ts` |
| Touch targets during initial ranking, partial progress, recovery and keyboard focus in each impact list | `tests/dashboard.spec.ts`, `tests/flow-switches.spec.ts` |
| Typing a rejected number, recovery with Escape or touch, guarded submission, folding and focus on entry | `tests/assumption-entry.spec.ts`, `tests/rate-entry.spec.ts` |
| Changing a sign with touch or keyboard, caret position, paired labels, growth previews and one-off payments | `tests/signed-entry.spec.ts`, `src/lib/utils/__tests__/changeSign.test.ts` |
| Exact cent tests, unrounded starting budgets and reset on desktop and phone | `tests/budget-precision.spec.ts` |
| Formatted euro amounts, caret position, validation, budget tests and restoring the previous amount | `tests/amount-entry.spec.ts`, `src/lib/utils/__tests__/groupedEntry.test.ts` |
| Shared and plan-specific calendar years in the slider value, asset table and spending rows | `tests/compare-calendar.spec.ts` |
| Edit from a result column with touch or keyboard, keep a draft and cancel a switch | `tests/compare-edit.spec.ts` |
| Annual coverage by plan, aligned figures, keyboard return, adding a plan after scrolling and comparisons across different budgets or periods | `tests/compare-budget.spec.ts` |
| Switching the comparison to signed differences in the plot, age reader and table | `tests/compare-difference.spec.ts` |
| Direct jumps to the plan list, assets, spending and assumptions, with focus at the heading | `tests/compare-sections.spec.ts` |
| Keep the comparison’s choices, calculation size and selected year across a language switch | `tests/compare-language.spec.ts` |
| Monthly spending, coverage, common ages and definitions in the plan comparison | `tests/compare-spending.spec.ts`, `src/components/simulation-compact/__tests__/compareSpending.test.ts` |
| Comparison column alignment, keyboard focus, per-plan differences and editing on phones | `tests/compare-inputs.spec.ts` |
| Offsetting expenses, tax modes, pension shares and growth rates in the differences filter | `tests/compare-cash-flows.spec.ts`, `src/lib/simulation/__tests__/planDiff.test.ts` |
| Funding and budget counts in the downloaded PDF, independent of bar length and colour | `tests/report-budget.spec.ts` |
| Cent and rate precision in shortfalls, change labels, the comparison filter and PDF text | `tests/assumption-precision.spec.ts`, `src/lib/pdf-generator/__tests__/formatters.test.ts` |
| Accepting an explicit age and year, retaining a refused entry and checking the next editable field when only one year fits | `tests/timeline-repair.spec.ts` |
| Choosing a retirement year by age and date, correcting an unavailable age and restoring the saved one | `tests/retirement-year.spec.ts` |
| Exact age and percentage entry, keyboard shortcuts, error recovery and short phone screens | `tests/slider-entry.spec.ts` |
| Exact withdrawal rates, negative yearly limits, guardrail examples and saving after switching rules | `tests/rule-entry.spec.ts` |
| Returning to a draft or saved plan from the home page, including step links across languages | `tests/landing-return.spec.ts` |
| Separate setup steps and completion status for each plan and workspace | `tests/setup-bookmarks.spec.ts` |
| The calendar year for coverage, shortfalls, rule comparison and yearly budget results, with an undated retirement average | `tests/calendar-outcomes.spec.ts` |
| Calendar years in the age selectors and their native options, including zoom, current-age changes and aggregate views | `tests/calendar-years.spec.ts` |
| Age labels and euro scale on the interactive asset charts, expanded and narrow layouts | `tests/asset-axes.spec.ts` |
| Typing exact ages, rates and path counts in setup, touch steps and preview feedback | `tests/setup-sliders.spec.ts` |
| Comparing a setup draft before saving, returning to a saved plan and keeping the typed name | `tests/setup-review.spec.ts` |
| Inspecting budget coverage from setup by keyboard or touch, including a personal minimum and historical starts | `tests/setup-budget.spec.ts` |
| Choosing the preview size, handling a late answer and retrying a failed full run | `tests/setup-sample.spec.ts` |
| Same euro display across setup and results, year selection and chart announcements | `tests/setup-display.spec.ts` |
| Setup corrections, leaving with invalid numbers, language changes and focus on return | `tests/setup-entry.spec.ts` |
| Pause projections for conflicting ages, focus the next editable field and restore the draft after reload | `tests/timeline-projection.spec.ts` |
| Age entry by keyboard, invalid punctuation, pasted text, setup and one-time income | `tests/age-entry.spec.ts` |
| Restoring saved slider values, keyboard focus, touch targets and related edits | `tests/slider-restoration.spec.ts` |
| Focus handling of the edit panel, Escape layering, Tab containment, compare mode focus return, reduced motion | `tests/onepage.spec.ts` |
| Section links, keyboard navigation, phone touch targets and focus on short screens | `tests/section-navigation.spec.ts` |
| Keyboard navigation during a slow download and recovery after a failed download | `tests/view-loading.spec.ts` |
| Monthly withdrawal on phones, keyboard and touch targets after edits, miniature chart after rotation | `tests/phone-draw.spec.ts` |
| Focus after leaving a comparison via the miniature chart, coverage, the quick list or review | `tests/compare-shortcuts.spec.ts` |
| Spending coverage through a selected age, touch at both ends, keyboard focus, saved comparisons and stale results | `tests/spending-coverage.spec.ts` |
| Full-run budget alongside plan success, by-year details and returning focus after rotation | `tests/result-budget.spec.ts` |
| Carry an exact amount to the fixed-budget age test, protect other entries and recover focus | `tests/budget-age-transfer.spec.ts` |
| Keep the chart reader on short tablets and show age and median on the plot when it falls below the phone toolbar | `tests/fan-value.spec.ts` |
| Success rate and saved change on separate touch targets, rotation and return to the same section | `tests/success-details.spec.ts` |
| Starting budget, personal minimum and spending gaps in one disclosure | `tests/starting-shortfalls.spec.ts` |
| Shortfall disclosure, counts, age selection and ledger handoff | `tests/shortfall-details.spec.ts`, `tests/funding-gaps.spec.ts` |
| Contrast of withdrawal figures during recalculation, in light and dark mode | `tests/result-in-view.spec.ts` |
| Asset range buttons, spoken endpoints, shared table columns and interval labels | `tests/asset-bands.spec.ts` |
| Full-screen comparison, keyboard return, table and zoom after rotation | `tests/compare-expanded.spec.ts` |
| Enlarging charts and tables, rotating a phone, preserving year and zoom, Escape and focus return | `tests/expanded-charts.spec.ts` |
| The same retirement year across strategy trends, details, cash flow and assets | `tests/strategy-year.spec.ts` |
| Annual total and rounding differences in the monthly budget’s accessible description | `tests/budget-rounding.spec.ts` |
| Time periods in comparison headings, sort options and expanded phone rows | `tests/strategy-periods.spec.ts` |
| Selected year and whole-retirement budget counts, chart taps and keyboard control | `tests/strategy-year-budget.spec.ts` |
| Budget shortfalls by year, switching rules at a fixed age, focus after closing | `tests/strategy-budget-years.spec.ts` |
| Budget amounts by share of paths, keyboard focus on return and protection for an unfinished amount | `tests/budget-levels.spec.ts` |
| Spending by rule in both euro settings, fixed chart position when choosing a year | `tests/strategy-money.spec.ts` |
| First draw shortcut, gross and net proceeds by age, disclosure and monthly and annual tax table | `tests/corridor-withdrawal.spec.ts` |
| Spending by year, pension marker, touch and keyboard selection, table values, linked ledger, scale and zoom | `tests/corridor-explorer.spec.ts` |
| Spending gaps and budget counts by rule, switching strategies, focus and unfinished entries | `tests/strategy-breakdown.spec.ts`, `src/lib/simulation/__tests__/budgetBreakdown.test.ts` |
| Budget links from coverage and spending gaps, field visibility, draft continuity and focus during loading | `tests/budget-links.spec.ts` |
| Age, budget and euro basis while scrolling the strategy table, focus after rotating | `tests/strategy-headings.spec.ts` |
| Touch, scroll and keyboard readings alongside mouse previews | `tests/chart-hover.spec.ts` |
| Spending and budget coverage by rule, shared age slider, narrow screens and keyboard focus when saving a rule | `tests/strategy-budget.spec.ts`, `tests/strategy-order.spec.ts`, `tests/strategy-inspector.spec.ts`, `tests/strategy-monthly.spec.ts` |
| Calendar years for the planned age, the comparison chart and table, and the combined trial | `tests/trial-years.spec.ts` |
| Age selection, keyboard and touch, focus when moving between the chart, settings and table, saving a copy, Undo | `tests/age-explorer.spec.ts`, `tests/retirement-age-planner.spec.ts`, `tests/age-variants.spec.ts` |
| Full annual cost in age trials, rounded monthly display, explicit cents, Escape and reset | `tests/age-cost.spec.ts` |
| Monthly budget, target success count, age limits, keyboard steps, Escape and focus after a refused comparison | `tests/age-targets.spec.ts` |
| Asset changes by age, signed table values, linked keyboard and touch controls and missing years | `tests/asset-changes.spec.ts` |
| Switching languages during a budget test, including unsubmitted values and ambiguous separators | `tests/budget-language.spec.ts` |
| Settings at 320 px, language names and focus after correcting a pending item | `tests/locale-switch.spec.ts` |
| Recorded and simulated payment years, correction from either field and focus after reconciling a date | `tests/payment-year.spec.ts` |
| Focus after a frequency choice, one-off ages, keeping the month and clearing the date on touch screens | `tests/payment-date.spec.ts` |
| Long change lists above Save, touch targets, focus after removal and access to related edits | `tests/quick-changes.spec.ts` |
| Funding age, stable chart width, focus and taps on the list of changes with Inputs open | `tests/result-strip.spec.ts` |
| Folding desktop inputs, keyboard navigation and saving with unfinished inputs | `tests/desktop-inputs.spec.ts` |
| Comparing results across end ages, switching euro units and returning focus | `tests/outcome-details.spec.ts` |
| Annual budget coverage before and after restoring selected edits, including rotation and no selection | `tests/review-budget.spec.ts` |
| Reviewing unsaved changes, previewing a selection, retry focus and short-screen controls | `tests/draft-review.spec.ts`, `tests/review-impact.spec.ts` |
| Saving a variant, keyboard focus, a long change list and access to actions in phone landscape | `tests/save-variant.spec.ts` |
| Switching, renaming and comparing plans on narrow screens, focus after actions and Ctrl/Cmd+Z inside the manager | `tests/plan-manager.spec.ts` |
| Restoring a deleted plan, guarding two drafts and correcting an invalid expense | `tests/plan-recovery.spec.ts` |
| Affected paths and monthly shortfall for a single year, keyboard, touch and currency | `tests/cashflow-shortfall.spec.ts` |
| First and repeat gaps by age, keyboard switches, rescaled bars and the cash-flow link | `tests/gaps-per-year.spec.ts` |
| Annual flows and monthly equivalents on the same slider without dividing balances | `tests/cashflow-month.spec.ts` |
| Paired cash-flow views, highlighting, scrolling long tables and rotating the tablet | `tests/cashflow-wide.spec.ts` |
| Touch help, reading with a pointer and dismissing explanations when their controls scroll out of sight | `tests/help-targets.spec.ts` |
| Cash-flow controls at least 44 px across, including item metadata, jump links and pencils | `tests/cashflow-touch.spec.ts` |
| Sankey keyboard model | `tests/cashflow-drilldown.spec.ts` |
| Accessible names of key controls (run button, section index, sliders), `<html lang>`, setup help text and progress | `tests/i18n.spec.ts`, `tests/workspace.spec.ts` |

CI runs all of these on Chromium; the iPad WebKit run is informational. Screen readers are not tested automatically — check VoiceOver/NVDA by hand for larger UI changes.
