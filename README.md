# Retirement Simulator

A retirement planner for German households (UI in German and English). It runs a
Monte Carlo simulation (500 runs by default, lognormal market returns) from today
through retirement and shows how likely the money lasts, what the spending
corridor looks like, and which levers move the result.

- **Explore the examples** on the home page without changing a plan. The
  preview uses 5,000 simulated paths for both the starting assumptions
  and the example with part-time work, an inheritance and a bequest goal.
  Each shows the rate at the simulator's starting run count as well. Choose
  an age on the chart or compare nominal balances with today's euros.
- **Pick up where you left off.** When you're signed out, the home page
  links to your draft or saved plan. If you paused setup, the main button
  shows which step opens next. Your plan name and numbers stay off the
  home page. If you switch plans, each remembers its own step on this
  device. The guest workspace and each signed-in account keep separate
  bookmarks. Choosing “Bring my plans” also copies their bookmarks.
- **Guided setup** (`/de/setup`) walks through your timeline, savings,
  budget and market assumptions. It remembers your place and the steps
  you finished. Inspect the preview by age as you edit. It starts with up
  to 300 simulated paths or all historical start years. Choose **All** in
  the preview to use every path in your plan. Editing the path count
  returns to the quick preview. Tap the budget figure to see how many
  paths cover the starting amount for everyday spending in every retirement
  year. If you have a monthly minimum, the preview checks that amount.
  The breakdown uses the same paths as the preview. It keeps amounts in
  today's euros even when the asset chart shows nominal values.
  Choose nominal or today's
  euros beside the balance. This switches the chart and its year values,
  and your choice carries through to results. The results page runs
  the plan with your selected settings. You can type the retirement age,
  annual return, inflation and number of paths between the step buttons.
  Rates accept up to two decimals. The path count accepts any whole number
  between 100 and 10,000, including values between slider ticks.
  If an entry needs correcting, use the button beside the error to restore
  the last accepted number. Before you leave setup or switch languages,
  you can review any remaining invalid entries alongside the values the
  draft will keep. Other edits stay in place.
  Before saving you can review each change against the example or the
  saved plan. A plan you have already edited and saved offers both Update
  and Save as new plan even when you kept its original name.
- **Read the timeline** in setup or under Zeit. Each age counts as a full
  budget year, so retirement from 60 through 90 covers 31 budgets. The gap
  before the main pension is part of that period. If the pension has its
  own start age, “Beginn ändern” takes you straight to the item.
- **The workspace** (`/de/simulation`) keeps the result visible while you edit
  your plan. On tablets and desktops, tap the arrows beside Annahmen to
  make more room for charts and tables. Tap again to resume editing.
  A link such as “Regel ändern” reopens the inputs at the right field.
  Escape takes you back to the link and restores the wider view.
  On phones, the bottom bar goes directly to Ergebnis, Geldfluss,
  Entnahme, Wirkung and Eingaben. Open Eingaben and return to the same
  section to keep your place. Tap the active section again to go to its
  start. On the phone’s results screen, tap the gross monthly withdrawal
  above the chart to see the first retirement year and its tax breakdown.
  Elsewhere, tap the small chart there to return to results.
  F6 moves between the active section and the inputs. Edits update
  a draft that you can save or discard.
- **Check the ages** if the calculation pauses. Retirement must fall
  after your current age and before the plan ends. “Zeit prüfen” takes
  you to an editable field, even when the retirement slider has no valid
  choice. The draft stays available after a reload. Saving, PDF export
  and results resume once the ages fit. Retirement after the pension
  age alone is a warning and keeps the calculation available.
  Setup and the editor show a possible age and calendar year. You
  can accept that change or enter a different age. If the plan is too
  short, extend it first and then choose a retirement year. A start
  after age 100 in an older plan also pauses the calculation because
  the model only supports retirement through age 100. You always
  enter your own current age.
- **Retry a calculation** with “Wiederholen” if a result is missing or
  out of date. Your changes stay in the draft. In Wirkung you can retry
  directly above either list. The comparisons and suggestions return
  once the calculation matches the draft again.
- **Switch languages** in Menü. Choose English or Deutsch to stay on the
  same setup step or workspace section. Geldfluss and the five-rule
  comparison remember the year you selected. An amount you're typing in
  the budget test stays separate from the last tested value. Valid entries
  use the new separators, including any trailing zeros. Invalid entries
  keep their original notation until you edit or reset them. The age test
  keeps its settings, inspected age and results for that plan, even if
  you are still typing. For an unfinished budget item you can keep editing,
  apply it to the draft or discard just that edit before switching.
- **Compare results** by tapping the change beside the success rate or
  the end balance. See how many paths succeeded and compare the median
  and a weaker outcome side by side. If the end age changes, tap the
  two ages. The comparison shows both endings and calculates the
  differences at the last age the plans share. Switching between nominal
  and today’s euros updates both the comparison and the workspace.
- **What a weak path leaves** is spelled out under the success rate: the
  monthly amount nine in ten paths kept up in every retirement year, next
  to the budget. A flexible rule can reach a high rate by spending less.
- **Say what a pension amount means.** The form asks beside the amount
  whether it is in today's euros (it rises with prices, right for the
  statutory pension) or a fixed payment, and shows what it pays and is
  worth at the start and at the end of the plan. A fixed statutory pension
  names its later value in the list and can be switched with one tap.
- **Budget met every year** sits beside the success rate on wide screens
  and below the chart on phones. A flexible withdrawal rule can reduce
  spending in a lean year. The plan can then cover the reduced expenses
  while missing the original budget. Select the figure to see the overlap,
  the years affected and the gaps. This check uses the complete run and
  your monthly minimum, or the unrounded starting budget if you have no
  minimum. A separate five-rule test keeps its own amount. From its results
  you can try that amount as a fixed monthly budget at different retirement
  ages. A transfer keeps the original unrounded value until you type a new
  one. If two amounts round to the same cents, compare their annual costs
  before choosing. Other age targets stay in place. You choose whether to replace an
  earlier test amount. Only the separate minimum action edits the plan.
  Choose the success rate in the headline or the pinned bar to reopen
  the full breakdown without leaving the tab. The adjacent change still
  compares the draft with the saved plan.
- **Check spending coverage** by tapping the age under “Reicht bis”.
  Pick a year to see how many paths covered spending every year through
  that age, including the years before retirement. The curve counts the
  spending requested under the selected rule. A separate legacy goal can
  lower the success rate. With a draft open, compare the curves only
  where the plan years overlap. “Geldfluss” opens the selected year.
  Closing the chart leaves your earlier selection alone.
  Choose **Test budget with 5 rules** here or in the spending gap
  details to see how often each rule sustains a monthly amount. This
  opens your last test for the plan, including any unfinished entry.
  It keeps your selected chart year and leaves the plan unchanged.
- **Return to your active plan** from a comparison. The miniature chart
  opens Results. The coverage chart opens Cash flow at the selected age.
  A field in the change list or its pencil in the review takes you to
  the matching input. Each shortcut keeps the current draft.
- **Review changes** by tapping the change count next to the plan name.
  Compare saved and draft values, jump to the exact field with its pencil
  or select several changes to take back together. Preview the success
  rate, median end assets and share of paths that covered the budget
  every year. Each row uses its own starting budget or minimum in today's
  euros. On a small screen, switch between results and budget coverage
  without changing which edits you selected. Each row shows the age
  at which its projection ends. The amount and the on/off switch for an
  item can be restored separately. The saved line stays on the chart
  throughout a long edit. If its calculation stops after a reload,
  “Vergleich wiederholen” above the chart or in the review restores
  the comparison without changing the draft.
- **Take back one change** with the × beside it, then use Undo to
  restore it. If other edits depend on it, the review opens with that
  change selected. When you scroll down, the list button in the results
  bar keeps those shortcuts within reach, even with Inputs open. The
  count beside Save opens the full review. The results bar keeps the
  funding age visible on tablets and on phones in portrait.
- **Choose a retirement year.** In setup or the plan editor, tap
  the year below the age slider. Each available year shows the age
  it represents. Changing your current age moves these dates while
  keeping the retirement age you entered.
- **Type an exact value** above any retirement age, market or withdrawal
  slider. Enter a whole year or a percentage with up to two decimals.
  Both 7.25 and 7,25 work. Press Enter to finish or Escape to return to
  the starting value. If the number is outside the range, the field shows
  the limits and which value the simulation is using.
- **Enter ages in whole years** in setup, Inputs and one-time income.
  The up and down arrow keys change the age by one year. If you type
  “5,4” or paste “5e1”, the field keeps the text visible for correction
  and the plan keeps the last accepted age.
- **Enter euro amounts** with a comma or decimal point where cents
  are allowed. Pasting “4.200,75 €” or “€4,200.75” gives the same amount.
  A single separator before three digits must match the local thousands
  separator. If in doubt, type the digits without grouping. Whole-euro
  fields flag cents so you can correct the amount before saving.
- **Enter a percentage** for savings growth, bond returns, volatility or
  tax assumptions using a comma or a decimal point. You can paste a
  signed rate such as −1,125 % and keep the extra decimal place. The
  setup wizard accepts the same notation for savings growth. Use **±** to
  enter a loss or change the sign of a growth rate or bond return on a
  keyboard without a minus key.
- **Edit a plan from its column.** Select the plan name above the
  outcomes or inputs to open its editor. If the current plan has unsaved
  changes, you can save, discard or stay in the comparison.
- **Compare annual budget coverage.** The outcome table shows each
  plan's monthly reference in today's euros. Choose a rate to see the
  starting budget or minimum, the paths that met it and the figures for
  each year. The details follow the comparison's sample size. A change
  in coverage points only appears for matching budgets and plan horizons.
- **Compare spending at the same age.** Move along the comparison chart
  or choose a year in its table. Each plan shows monthly spending at P10
  and the median alongside the share of paths with no spending gap through
  that year. The two age buttons jump to the first and last retirement
  years all plans have in common within the visible range.
  If the plans start at different ages, the year appears beside each
  plan instead of above the group. For example, a plan starting at 58
  reaches age 60 three years before one starting at 55. The asset chart
  and spending table still compare the same age.
- **Expand the asset comparison.** The diagonal arrows give the chart
  or table the whole screen. Keep your age, period and choice of medians
  or differences when you close it. Escape closes an open options menu
  first, then returns to the same chart.
- **See small differences between plans.** In the asset chart, select
  “Difference” to put the active plan at zero. Each line shows another
  plan’s median minus the active plan’s median, using the whole euros
  shown for that age. The table follows the same selection. A blank
  stretch means the two plans have no ages in common there.
- **Jump to a comparison section.** Open the comparison heading to
  go straight to assets, spending or assumptions. The first menu item
  returns to the plans and their outcomes. The comparison keeps the
  age you chose. Back still takes you out of the comparison in one step.
- **Change languages during a comparison.** The plans, run size, age,
  chart scale, table, difference view and filters follow you between
  German and English. You return to the section you were reading when
  the translated results are ready. The controls stay in memory while comparing.
  Closing the comparison clears them and keeps the selected plans.
- **Check the assumptions side by side.** The count beside Assumptions
  tells you how many rows differ. Each value in bold differs from the
  first plan. The plan names stay in view as you scroll. Choose a name
  with its pencil to edit that plan.
- **Compare small changes** with the differences filter. A change of €1 a
  year shows up in the monthly budget down to the cent. Changes, comparisons
  and PDF reports retain the cents you entered for a minimum or bequest and
  the decimal places in your return and withdrawal rates. Moving money
  between budget items shows each change even if the total stays the
  same. The comparison also shows differences in how an income or pension
  is taxed and how individual amounts grow.
- **Correct a rejected number** in Inputs. “Eingabe prüfen” takes you
  back to the field, even in a folded group. Fix it or tap the arrow
  beside the warning to use the previous value. Escape does the same.
  Save and PDF export return to unresolved entries. Discard drops those
  entries along with the draft. Undo restores the valid changes.
- **Restore a slider** by tapping the saved value between its limits.
  The tick marks the saved position while you try a different retirement
  age, market setting or withdrawal rate. Undo brings back the value you
  just tried. On a phone, find Undo at the top of Inputs while you edit.
  Saving the plan sets a new reference for each slider.
- **Try retiring a different year.** In Wirkung, open the combined
  trial and tap the retirement age. Try any age available in the
  editor, earlier or later. Choosing your current plan's retirement
  age removes that change while keeping the other choices.
- **Try a new savings amount.** In the combined trial, tap savings
  and enter a total in whole euros per year or per month. A monthly
  entry counts twelve times in the year. If the annual amount does
  not divide evenly, the average is a guide only. The exact annual
  figure stays in the trial. You can also try saving less or start
  from zero.
- **Compare budgets before applying a trial.** The combined result
  shows the monthly amount, the first age and the number of paths
  that meet it every retirement year. Both amounts use today's euros.
  If a spending change lowers the starting budget, the difference
  column flags the new amount. It only compares coverage rates for
  the same amount, including a personal minimum.
- **Choose a spending reduction.** In a combined trial, tap the
  proposed spending amount to choose a cut from 1 to 100%. The default
  is 10%. Each selected recurring cost is rounded separately. Whole
  euros stay in whole euros and imported amounts with cents keep cents.
  For small changes the preview shows cents, or the yearly amounts if
  both monthly figures round to the same cent. One-off and switched-off
  items stay unchanged.
- **See which expenses change.** In Wirkung, open the list below the
  spending change or inside the combined trial. Check the current amount,
  proposal and difference per month or year. Expenses that only apply
  for part of the plan come first. Reviewing the list leaves the draft
  unchanged.
  In the combined trial, uncheck individual bills you want to keep at
  their current amount. The result updates using only the selected items.
  Clear the selection to try a cut on just one expense, or select all
  to restore the original trial.
- **Save a variant** from the arrow beside Save. Check each change against
  the saved plan and name the variant. The original stays active with its
  saved values. Open the copy or compare both from the confirmation.
  When you save a lever from Wirkung, the preview includes earlier draft
  edits too. The draft stays open in that case.
- **Undo** a discard, reset or applied scenario from its notice or with
  Ctrl/Cmd+Z outside a text field. Newer edits stay in place. If you have
  changed the same setting again, choose which value to keep. This updates
  the draft and leaves the saved plan alone.
- **Manage plans** from the top of the plan menu. Each plan shows its
  retirement age and starting assets. Choose “Vergleichen” on a saved
  plan to compare it with the current draft. Copying, renaming or restoring
  another plan keeps the draft open. Undo also works inside the list.
- **Switching plans** restores the figures and chart for the selected inputs
  if they were calculated recently. Otherwise the workspace shows the chosen
  retirement age and a loading state while the new calculation runs. The
  workspace keeps up to six results in memory for the current account.
  While you edit, one place is reserved for the saved plan.
- **Recover a deleted plan** with Undo in the confirmation. The saved
  values and any draft come back separately. If two plans have drafts,
  you can save the current one first or cancel and use Undo again later
  while the notice is open. An inactive plan stays inactive on recovery.
- **Read the asset chart.** The scale on the left shows the euro amounts.
  The highlighted age below the chart follows the marker, even between
  regular age labels. When labels would overlap, the selected age stays
  visible. This works on the home page, in setup, in results and in
  the plan comparison.
- **Explore a year** in Ergebnis by tapping the asset chart, selecting a
  milestone label or using the arrow keys. The table and Geldfluss follow
  the selected age. Choose “Ruhestart folgen” to track the planned
  retirement age again. The chart options let you focus on working years,
  retirement or a range of ages you choose.
  Every age picker in a single plan’s results pairs the selected age
  with its calendar year. This includes setup, the cash-flow ledger,
  funding gaps, coverage through a given age and all five withdrawal
  strategies. The retirement average has no single year. Today’s age falls
  in this year, even when a chart is zoomed in or starts at retirement.
  Choose “8 von 10” or “6 von 10” to read the middle 80% or 60% of balances.
  The vertical marker and amounts follow the selected band. The compact
  table opens at the same age with the matching columns.
- **Explore spending by age** under Entnahme. Tap the chart, select the
  pension marker or use the arrow keys to see monthly spending, the
  withdrawal rate and funding sources for that year. Expand the average
  withdrawal to see gross proceeds, tax and the amount available per
  month and per year. The first draw on the result page takes you back
  to the retirement year, even after exploring later ages. Open the annual
  table at the same age or follow the link to Geldfluss. Chart options
  adjust the age window and show the full planned ceiling.
- **Expand either chart** with the diagonal arrows beside the chart
  options. The selected age, zoom, scale and table view carry over.
  Use the inward arrows or Escape to return to the plan, or open
  Geldfluss directly at that age.
- **Explore funding gaps** by opening “Ausgabenlücken im Detail” below
  the asset chart. Each path is counted at its first gap. Choose an age
  to see both the new cases that year and the total through that age.
  Jump to the earliest or most frequent first gap. Geldfluss opens at
  the selected year and shows averages across all simulated paths.
  Everyday spending is measured separately. See when it first fell
  below the starting budget, the size of the monthly gap and how many
  years it lasted. The count includes paths that still covered all
  planned spending under the withdrawal rule. A personal minimum
  replaces that budget. An inheritance target has its own count.
- **See what changed** by opening “Änderung” under the asset chart while
  editing a plan. The bars compare the draft and saved medians at each
  age. Tap a bar or jump to the largest difference in the visible range.
  A dash marks an age outside the saved plan.
- **Geldfluss** shows the average amounts booked across the simulated paths.
  If there is enough room the diagram stays beside the itemized table.
  Opening a group in either view updates both. Folding the inputs on
  a landscape tablet or rotating the screen keeps the selected row in
  sight as the layout changes.
  In the breakdown, tap an item's name, dates or share to focus its
  Edit button. Enter opens the form. Escape returns to the item.
  Jump to retirement, the first pension payment or the sum over retirement.
  Choose a measure above the yearly bars to see the annual amount and
  its monthly average across all paths. The monthly figure divides the
  full year by twelve, including one-off items in that year. The closing
  balance is a point in time and stays in full. Choose “Alle Jahre” to find
  the same year and column in the table. Unfunded spending appears separately
  from the cash actually received. For a selected year, the line
  below the summary counts paths where more than 1% of the requested
  spending was unfunded that year. Its monthly figure averages the gaps
  in those paths alone. Tap it to see how this differs from the annual
  figure across all paths. Both follow the euro setting.
- **Compare up to three plans** in `#compare`. Tap the chart to see each
  plan’s median balance at the same age. A dash means that the age falls
  outside a plan’s projection. Choose “Nur Unterschiede” to focus on the
  assumptions and cash flows that differ.
- **Edit an amount** by selecting it in Einnahmen & Ausgaben. Press Enter or
  leave the field to apply it to the draft. Escape cancels the edit. The
  pencil opens the full item, including dates and tax settings.
- **Schedule a one-off payment** by typing its age or choosing retirement,
  statutory pension age or the end of the plan. These shortcuts set a
  fixed age. The optional calendar follows your age edits and keeps the
  chosen month. Clear the date to keep just the age. If you leave both
  empty, the payment falls in the first year of the plan.
  If a saved date and the calendar year of the booked age no longer agree,
  the list shows both. The simulator still uses the age. In the editor,
  update the date or move the payment to the age that now matches the date.
  The latter option is available for years within the plan.
- **Preview annual growth** in a recurring item’s advanced options.
  The example applies one year of growth to the amount you entered. It
  shows today’s euros for an inflation-linked payment and nominal euros
  otherwise. Switching to a one-off hides annual growth. Switching back
  before applying the item restores your entry.
- **Save an open item** with the plan’s Save button or Ctrl/Cmd+S. An
  invalid entry keeps the draft open and brings you back to the field.
  Choose “Übernehmen” inside the item to apply it to the draft only. When
  you switch plans the save or discard choice includes the open item.
- **Edit a payment period** with the pencil. A blank pension start follows
  the plan’s statutory pension age. Leaving both ages blank on a recurring
  expense keeps it in the retirement budget. Setting either age schedules
  an additional expense for the indicated years. Undoing a removal or
  template addition keeps later edits to other items.
- **Budget nach Alter** in Einnahmen & Ausgaben shows which entries apply
  in each year. Jump between changes or select an age on the bars. Totals
  use the amounts entered, before tax, growth, inflation or adjustments by
  the withdrawal rule. Select a row to edit it. In the workspace, follow
  the Geldfluss link to inspect the simulated payments at that age.
- **Adjust the Vanguard guardrails** in Entnahme. Enter a positive rate
  for the maximum yearly increase and a negative one for the maximum cut.
  Use **±** on a phone. An example shows what the two limits mean for
  €1,000 of spending in the previous year, in today’s euros. The example
  shows the limits before taking pensions and other income into account.
  With the percentage or lifecycle rule, the annual spending floor shows
  its monthly equivalent. The separate monthly lifestyle minimum tests
  budget coverage without changing withdrawals.
- **Withdrawal comparisons** in Entnahme show how five rules perform on the
  same market paths. The retirement average shows success and “Budget
  gedeckt” side by side. Success follows each rule’s spending and any
  bequest goal. The budget column counts paths that covered the same
  monthly amount in every retirement year. On phones the count sits
  beneath each rule. Select a retirement year to see that year’s spending,
  planned floor and spread. A year selected on the asset chart, in cash
  flow or on the spending chart carries into the comparison. Choosing a
  year in the comparison moves the other charts to it. Return to the
  retirement average to keep the last year on those charts. As you
  scroll, the column headings keep the selected age or tested amount
  and euro basis in view. An unsubmitted entry leaves the figures and
  their label on the previous test.

  Select a **budget percentage** to see how the two checks overlap.
  The table counts paths where spending stayed covered but the everyday
  budget fell short, and paths with a spending gap despite meeting the
  monthly target. A missed legacy goal reduces the success rate separately.
  Switch rules in the dialog to inspect the same budget without changing
  the plan. “Budget prüfen” returns to the amount field with any unfinished
  entry intact. The table and breakdown show the same monthly gap to the
  cent. A positive gap smaller than a cent is marked “<€0.01”.

  Choose “Nach Alter” in the budget breakdown to see the years in
  which recurring spending fell below the target. Each bar counts
  paths with a shortfall in that year. The monthly gap is the mean
  across those paths in today’s euros. Compare the most frequent
  misses with the largest average gap. Switching rules keeps the
  same age and closing the dialog restores the original table.

  In “Budget prüfen”, choose **Budget finden** to check the reverse
  question. Choose a share of the paths. Each rule shows the highest
  monthly amount in today's euros covered in every retirement year in
  at least that many paths. The actual count includes ties. Choose a
  positive amount to test it across the five rules without editing the
  plan. An unfinished entry stays in the field until tested or reset.

  The budget test also shows the annual amount. Dividing a yearly
  expense by twelve can leave a fraction of a cent. If a monthly entry
  differs from the starting budget by less than a cent, the comparison
  explains how much that adds or subtracts over a year. Reset returns
  to the exact plan amount.

  Choose an age to inspect spending in that year. The headers and the
  sort menu name the periods for each amount. Success still runs through
  the plan's end age, and the total still spans every retirement year.

  Tap a column heading to sort, tap again to reverse the order and a third
  time to return to the original order. “Strategie” also offers every
  ordering on phones, including the figures below each rule. Missing
  figures stay last. Sorting follows the selected year and budget without
  changing the plan.
  Choose “Verlauf” to see all five monthly spending ranges on the same
  scale. The dashed line follows the active rule. Tap or drag on any chart
  to read the same year across all five. Select another rule’s success rate
  or monthly spending to see path counts and compare that rule with the
  active one. The selected measure comes first. Explore the monthly
  difference by age at P10, the median or P90. Choose a year to compare
  the two rules in both today’s euros and nominal euros. The budget
  comparison shows how often the spending target was met at that age
  alongside the stricter test of meeting it in every retirement year.
  The difference chart and the retirement average stay in today’s euros
  so you can compare purchasing power over time. “Als Plan speichern” copies
  the draft with the chosen rule, preserving the original run count and
  monthly minimum. “Übernehmen” applies the rule to the draft with Undo.
  “Budget prüfen” shows when gaps begin, how long they last and how much
  is missing. The monthly amount in today's euros starts at the plan's
  reporting minimum or, if unset, the unrounded retirement budget. The
  comparison counts actual recurring spending after scheduled expenses. If
  you type a value, the test uses those exact cents even when the displayed
  amount looks identical. Reset returns to the full-precision starting
  value. Simply pressing Enter without editing keeps the original value.
  Testing another amount updates the overview and rule details and
  leaves the plan unchanged. While you type, the label above the
  table identifies the amount still in use. Press Enter to test the
  new amount or Escape to return to the last one. The link below the
  table sets the tested amount as the draft’s monthly reporting minimum.
- **“Wann in Rente?”** checks a fixed monthly budget in today's
  euros against a target success rate. See the first age that meets the
  target alongside your planned age. Both show the calendar year,
  as do the table and the combined trial. Choose an age on the chart, in
  the selector or via a success rate in the full table. The comparison
  shows the change in success rate and supported monthly spending relative
  to your plan's age. The table shows the gain for one extra working year.
  The initial fixed budget uses the full annual cost of the plan’s
  ordinary expenses. When that total cannot be split exactly into twelve
  monthly amounts in cents, the result also shows the annual total.
  Entering a monthly amount uses those exact cents. Reset restores the
  original annual cost.
  “Test ändern” accepts a monthly budget with cents and a whole percent
  target. It shows the yearly cost and the minimum number of paths or
  historical start years that must succeed. The last age tested follows
  the horizon until you set a limit. If a shorter horizon
  leaves your choice outside the range, tap the new limit to follow it
  again. Escape restores the current field. “Zurück zu Planwerten”
  resets the test. Applying an age changes only the draft’s retirement
  age and offers Undo. “Als Plan speichern” makes a copy of the draft
  with that age, including earlier edits. The test budget, income choice,
  probability, date range and calculation settings stay in the test. The
  original remains open and you can compare the two plans immediately.
- **Wirkung** shows the inputs each proposed change would affect alongside
  its measured effect. Apply a change to the draft or save a separate plan.
  The bars compare changes against one zero line in each list. At success
  rates of 99% or higher, both lists compare end assets on a weak path,
  the balance only one path in ten falls below. The baseline, changes and outcomes follow the euro switch
  without another simulation. Tap an uncertain item's name, amount or
  dates to edit it. Each list shows its own calculation progress. If a
  run fails, retrying finishes the missing comparisons for the same draft.
  The switches appear in their measured order and stay in place as you test items.
  If a budget item is still open, its switch and any new amounts stay in
  sync. Before a spending cut affects unfinished edits, you can keep
  editing or apply both. Undo restores the amount you entered.
- **Uncertain assumptions.** Beside the success rate the result shows what
  one point less and one point more return would do to it. The line leads to
  “Unsichere Annahmen” in Wirkung, which also tries higher inflation and a
  longer life, each with the monthly amount nine in ten paths keep. These
  are measurements, not suggestions, so there is nothing to apply. Plans on
  recorded history only test the longer life.
- **Gemeinsam testen** in Wirkung lets you try retiring later, saving
  more and spending less in any combination. The checked changes run
  together with your plan’s settings. Compare the success rate, median
  balance and weak path with your current draft. Apply the
  selection in one step or save it as a new plan. Undo restores the
  previous draft, including edits made before the test.
- **Risk details** below the asset chart separate unfunded expenses, missed
  lifestyle budgets and paths that miss only their bequest goal. The result
  includes the number of successful paths and Monte Carlo sampling uncertainty.
  Select “Alle im Jahr” to see all paths with a gap in a particular year
  and their average monthly shortfall. “Erste Lücke” counts only paths
  that first ran short in that year. Both views keep the age you picked.
- **Living alone** is one more uncertain assumption for couples: from the age
  at which half of all couples are down to one person, the largest pension
  drops to the 55 % survivor's pension and the budget to 70 %. The reduction
  of a survivor's pension by other income and the change of the income-tax
  tariff are left out.
- **Costs per year** sit beside the return in setup and under Markt: fund
  charges plus custody and advice fees, taken from the whole portfolio every
  year. They also apply to recorded market history, whose index returns are
  before costs. Existing plans keep 0 until you enter something.
- **Life expectancy** stands under the plan's last age: how many women and men
  of your age outlive the plan, and for couples how often at least one does.
  The figures come from the German life table 2023/2025 (Destatis) and leave
  out future progress. They inform the horizon and never enter the simulation.
- **Vorabpauschale** is part of the tax settings. Enter the base rate the
  ministry of finance publishes each January (3.20 % for 2026) and the plan
  pays tax on the yearly minimum amount the January after a gain, uses that
  year's allowance for it and credits it when you sell. The cash flow and the
  first sale name the tax. The rate stays the same in every year. Existing
  plans keep 0, which leaves it out.
- **Health and care insurance** can come off each pension: the advanced options
  of a pension take the share of the gross amount that is withheld. The cash
  flow then shows taxes and contributions together. If the plan already has a
  health-insurance expense, the form warns that it may count twice; a plan
  without one offers an item for the years between work and pension. Existing
  plans keep 0. Contributions on investment income are not modelled.
- **Portfolio inputs** accept opening unrealised gains or losses. New plans
  credit one-off income in the booking year. Existing plans keep their timing.
- **Plans** let you keep up to 12 named versions in `localStorage` (per Google
  account when signed in). If a name is taken, the field shows the exact
  numbered name before you save. Built-in plans reserve both their German
  and English names so switching language keeps the choices distinct.
- **Cloud sync** (optional): with Google sign-in and an Upstash Redis store, plans
  follow the account across devices. A schema guard (`x-plan-schema` header) stops
  an outdated tab or server from overwriting newer plan data and asks for a reload.
- **Pension papers** (optional): signed-in people upload statements or contracts,
  Claude reads them, and the checked figures become entries with their yearly
  increase and possible early starts. Needs sign-in and cloud sync; every
  account enters its own Claude API key, stored encrypted
  (`docs/specs/2026-12-24-pension-import.md`).
- **Flow switches**: any income, expense or pension can be switched off without
  deleting it (`docs/specs/2026-09-28-flow-switches.md`); "Unsichere Posten"
  measures what each uncertain item is worth.
- **PDF report** with the result, annual budget, first-year withdrawal and
  asset projection on the first page. Export the result on screen or include
  the item you are editing. The browser builds the report on your device.
- **Build id**: `NEXT_PUBLIC_BUILD_ID` (set to the commit by the deploy workflow)
  is sent as `x-build-id`; a tab running an older bundle offers a reload.

## Tech Stack

- Node.js 24.14.0, pnpm 10, TypeScript 5
- Next.js 16.5 (App Router) with Turbopack, React 19
- Tailwind CSS 4 + shadcn/ui, interactive SVG charts with keyboard and touch controls
- Zustand, zod, next-intl
- Auth.js (next-auth v5) + Upstash Redis REST, both optional
- React PDF (`@react-pdf/renderer`) for report generation
- Jest + ts-jest for unit tests; Playwright for E2E

## Prerequisites

- Node.js 24.14.0 or newer on the Node 24 line (see `package.json#engines`, `.nvmrc`)
- pnpm >= 10 (`corepack enable` recommended)

## Development

```bash
pnpm dev             # Start dev server (Turbopack, :3000)
pnpm build           # Production build
pnpm start           # Serve the production build
pnpm lint            # ESLint
pnpm typecheck       # tsc --noEmit
pnpm test            # Jest unit tests (pnpm test:coverage enforces coverage floors)
pnpm test:e2e        # Playwright E2E, Chromium (starts its own dev server)
pnpm test:e2e:webkit # Playwright E2E on iPad WebKit
```

To free port 3000 and start dev quickly: `./dev.sh`. See `CONTRIBUTING.md` for
the E2E options and `DEPLOYMENT.md` for the CI/CD pipeline.

## Google Authentication & Account Sync

Sign-in is powered by [Auth.js (next-auth v5)](https://authjs.dev) with the Google
provider and a **JWT session strategy** — there is no user database. Two separate
capabilities sit on top of it, and each is switched on by its own environment
variables:

| Capability | Needs | Effect |
| ---------- | ----- | ------ |
| **Sign-in** | `AUTH_SECRET` + Google client id/secret | Several Google accounts can share one browser, each with its own plans in a namespaced `localStorage` key. Device-local. |
| **Account sync** | the above **plus** `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Plans are additionally stored per Google account on the server and follow that account to every device and browser it signs in on. |

### Optional by design

Both switches degrade gracefully and independently:

- **Nothing configured** — the app builds, runs and tests exactly as before.
  `/api/auth/*` answers `404`, no session is ever fetched, and the sign-in
  control renders disabled with a "Sign-in not configured" tooltip.
- **Auth configured, no storage** — behaviour is exactly the pre-sync one:
  plans live in a per-account `localStorage` namespace on that device.
  `/api/plans` answers `501` once, the client stops asking for the rest of the
  session, and the account menu keeps showing the plain "Signed in" label.
- **Both configured** — plans sync, and the account menu shows a
  "Synced · just now" / "Syncing…" / "Offline (stored on this device)" line.

Signed **out** is untouched in every case: the anonymous workspace is
device-only and is never uploaded.

### Setup checklist — *Google-Konto-Sync einrichten*

Work through A, B and C, then redeploy. `<domain>` below is your production
domain, e.g. `retirement-simulator.vercel.app` or `plan.example.com`.

#### A. Google Cloud Console — the OAuth client

1. Open [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials)
   and pick or create a project.
2. Configure the **OAuth consent screen** (External is fine). Only the
   `openid`, `email` and `profile` scopes are requested; no Google API access is
   needed. While the app is in *Testing*, add every Google account you want to
   sign in with as a **test user** — otherwise sign-in fails with `access_denied`.
3. **Create credentials → OAuth client ID → Web application.**
4. **Authorised JavaScript origins** — scheme + host, **no path, no trailing slash**:
   - `https://<domain>` ← the production domain
   - `http://localhost:3000` (only if you want local sign-in)
5. **Authorised redirect URIs** — must be exactly:
   - `https://<domain>/api/auth/callback/google`
   - `http://localhost:3000/api/auth/callback/google` (local only)
6. Copy the **client ID** and **client secret**; they go into block B.

#### B. Vercel — authentication variables

Project → **Settings → Environment Variables**, scope **Production** (see
[preview deployments](#vercel-preview-deployments) below):

| Variable | Value |
| -------- | ----- |
| `AUTH_SECRET` | output of `openssl rand -base64 32` (or `npx auth secret`) |
| `GOOGLE_CLIENT_ID` | from step A.6 |
| `GOOGLE_CLIENT_SECRET` | from step A.6 |
| `AUTH_TRUST_HOST` | `true` |

Stop here and redeploy if you only want per-account separation on one device.

#### C. Vercel — storage for the plans

1. Project → **Storage → Create Database → Upstash (Redis)** in the Vercel
   Marketplace (the free plan is far more than this needs — one JSON blob of a
   few kB per account), and connect it to the project.
2. The integration injects `KV_REST_API_URL` and `KV_REST_API_TOKEN` into the
   project automatically. Confirm both appear under **Environment Variables**
   for **Production**.
3. Creating the database outside Vercel works too: set `KV_REST_API_URL` /
   `KV_REST_API_TOKEN` (or the equivalent `UPSTASH_REDIS_REST_URL` /
   `UPSTASH_REDIS_REST_TOKEN`) by hand from the Upstash console's REST section.

#### Then: redeploy

The configured/unconfigured decision is resolved at build time, so
**changing any of these variables requires a redeploy** (re-run the deploy
workflow, or push) before it takes effect. The production deploy fails if the
pulled env lacks any of them (see `DEPLOYMENT.md`).

Verify: sign in on device 1, create a plan, sign in with the *same* Google
account on device 2 — the plan is there, and the account menu reads
"Synced · just now".

### How sync behaves

The protocol is written down in
[`docs/specs/2026-11-09-sync-protocol.md`](docs/specs/2026-11-09-sync-protocol.md).
In short:

- Storage is one JSON blob per account under the Redis key
  `plans:v1:<hash-of-account-id>` (plus `…:meta` for its revision) — the raw
  account id or e-mail never becomes a key. Blobs above 256 kB are rejected.
  Preview and development deployments prefix the key with `VERCEL_ENV`, so they
  never touch production data even when they share its credentials.
- Plans are merged **per plan** against what the device last synced: a plan
  changed on one device only wins; a plan changed on two devices is kept
  **twice** — the account's version, and this device's as "… (copy from this
  device)". There is no field-level merge.
- A deleted plan stays deleted on every device (the deletion is remembered for
  180 days); a plan that was edited elsewhere in the meantime survives.
- First sign-in on a device with local plans and an empty account **seeds** the
  account; a fresh device with an untouched workspace **adopts** the account's
  plans; otherwise the two sets are merged. Nothing is dropped to honour the
  `MAX_PLANS` limit: what does not fit stays where it is, and the account menu
  says so.
- Every write names the revision of the account it is based on; if another
  device wrote in between, the write is refused and the tab merges again.
  Nothing is pushed before a pull has succeeded.
- Pushes are debounced ~2 s after a plan changes (and flushed when the tab is
  hidden or closed, and before sign-out); pulls happen when the tab regains
  focus. Unsaved slider edits (the working copy) stay on the device until you
  save them into a plan. The selected plan is per device.
- Every failure — offline, storage down, expired session — silently degrades to
  device-local behaviour and retries on the next change or focus. A storage
  read that fails is never mistaken for an empty account.

### Environment variables

| Variable               | Required | Notes                                                            |
| ---------------------- | -------- | ---------------------------------------------------------------- |
| `AUTH_SECRET`          | for sign-in | Signs the session JWT. `openssl rand -base64 32` (or `npx auth secret`). |
| `GOOGLE_CLIENT_ID`     | for sign-in | OAuth 2.0 Web application client ID.                              |
| `GOOGLE_CLIENT_SECRET` | for sign-in | OAuth 2.0 client secret.                                          |
| `AUTH_TRUST_HOST`      | Vercel   | Set to `true` so Auth.js trusts the forwarded host. Needed for preview deployments, whose hostname is generated per build. |
| `AUTH_URL`             | rarely   | Explicit callback base, e.g. `https://your-app.vercel.app/api/auth`. Only needed behind a proxy that rewrites the host; leave unset otherwise. |
| `KV_REST_API_URL`      | for sync | Upstash Redis REST endpoint. Injected by the Vercel Marketplace integration. |
| `KV_REST_API_TOKEN`    | for sync | Upstash Redis REST token. Injected by the same integration. Server-only — never exposed to the browser. |

All three of `AUTH_SECRET`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` must be
present — any missing one keeps auth switched off. `NEXTAUTH_SECRET`,
`AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are accepted as aliases, as are
`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` for the storage pair.
Sync additionally requires sign-in to be configured: storage without auth stays
switched off, because there is no account to store anything under.

### Local setup

```bash
cp .env.example .env.local
# fill in AUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
# optionally add KV_REST_API_URL / KV_REST_API_TOKEN to exercise sync locally
pnpm dev
```

`.env.local` is git-ignored. `.env.example` is the only committed env file and
contains no secrets.

### Vercel preview deployments

Google does **not** support wildcards in redirect URIs, so the per-commit preview
hostnames (`your-app-git-<branch>-<team>.vercel.app`) cannot each be registered.
Pick one:

- **Leave auth off on previews** (the default and simplest): don't add the
  variables to the Preview environment. Previews then show the disabled
  sign-in control and everything else works — this is exactly what the graceful
  degradation is for.
- **Use a stable preview alias**: assign a fixed domain (e.g.
  `preview.your-domain.com`) to the preview branch, register only that redirect
  URI, and set `AUTH_URL=https://preview.your-domain.com/api/auth` plus
  `AUTH_TRUST_HOST=true` for the Preview environment.

In the Vercel dashboard add `AUTH_SECRET`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET` and `AUTH_TRUST_HOST=true` to **Production** (and to
Preview only if you took the stable-alias route). The pages are statically
rendered, so **redeploy after changing these variables** — the
configured/unconfigured decision is baked in at build time.

### Per-user local data

While signed in, the Zustand persistence keys gain a suffix derived from a
stable hash of the Google account id (`retirement-simulator-store::u-<hash>`),
so two accounts on one browser never see each other's plans. The raw account id
or e-mail never appears in a storage key. Signed out, the original unsuffixed
keys are used, so data created before sign-in existed is untouched. See
`src/lib/stores/persistenceKey.ts`.

This namespace remains the working copy even with sync switched on: the browser
is the source of truth and the server holds a mirror per account
(`src/lib/stores/planSync.ts`, `src/lib/server/planStore.ts`). Without storage
configured it is **device-local separation, not sync or security** — the data
lives in the browser and is not protected from anyone with access to it.

## PDF Generation

The PDF button captures the chosen plan name, inputs and euro display.
When an item is open with changes, you can export the current result and
continue editing, or apply the item to the draft and export the recalculated
result. Neither choice overwrites the saved plan. A draft is marked on the
cover, in the running headers and in the filename.

The timeline pairs ages with calendar years for the plan, even when
the simulation uses historical returns. A pension can start at a
different age from the statutory pension age.

The figures below the timeline show two counts and percentages. One
tracks spending through the last year of the plan. The other tracks
the monthly minimum in every retirement year. Without a minimum, the
report checks the original monthly budget at its full precision.
It also shows how many funded paths fell below that amount. Budgets
and monthly gaps use today's euros in either display mode.
A temporary comparison budget stays out of the report until applied.

The browser lazy-loads `src/lib/pdf-generator/client/generateReportPdf.ts`, which
maps the plan and its results into report content and renders the document with
React PDF in a dedicated worker. The only requests are GETs for that chunk, the
worker bundle and the four font files, all from the app's own origin.
