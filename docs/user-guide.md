# Stake Presidency Tools — User Guide

This guide is for the stake presidency and high council members actually
using the app day to day. If you're setting up the project itself, see the
main [README](../README.md) instead — this doesn't cover installation,
Firebase configuration, or deployment.

## Signing in

Go to the app's URL and click **Sign in with Google**. Use the same Google
account your stake clerk or administrator has on file for you.

Signing in only proves who you are — it doesn't automatically give you
access. If your account hasn't been added to the app yet, you'll land on an
**"Access not yet granted"** screen after signing in. That's expected the
first time: it means your sign-in worked, but nobody has approved your
account yet. Let your Stake Clerk or Admin know you've signed in once (this
step can't be skipped — they need your account to exist before they can
approve it), and they'll add you. Once they do, the screen updates on its
own — no need to sign in again or refresh.

## Roles

There are two roles in this app:

- **Stake Presidency** — full access: create and edit any calling, release,
  or priesthood advancement; delete a workflow created in error; advance or
  roll back any step; override sustaining requirements when needed,
  including bulk-marking every outstanding unit sustained at once; and the
  only role that can mark (or undo marking) a calling or release recorded
  in LCR, from the **LCR Recording** page.
- **High Council** — sees a calling, release or advancement only once it
  reaches the high council's stage: nothing while it's still Proposed; a
  calling the council votes on, and every priesthood advancement, from
  Stake Presidency Approved; and a release or a calling with no council
  vote (such as a ward calling) only once the presidency has approved it
  for announcement. On the Units page, an approved item appears from the
  Monday before its Sunday (read-only, so you can prepare) and can be
  recorded from that Sunday on. High
  councilors can only act at specific points: casting a vote (approve or raise a concern) on a proposal once
  it's reached Stake Presidency Approved; recording what happens during a
  Sunday visit to a unit — sustaining, presenting releases for a vote of
  thanks, setting apart, or ordaining, in person; and, once a calling has begun Finalizing, logging
  that it was set apart even outside a Sunday visit, always under their
  own name. Setting apart is limited to the callings the General Handbook
  (30.8) lets a high councilor set apart — for others, such as a
  bishop's counselor or an elders quorum president, only the stake
  presidency can record it, and the calling's page says so.

Your role is set by whoever administers the app for your stake — there's no
way to change your own role or anyone else's from inside the app.

## Getting around

The navigation bar has these sections (two extra ones, **Announce** and
**LCR Recording**, only show for the presidency):

- **Dashboard** — your starting point after signing in.
- **Units** — pick the ward or branch you're visiting this Sunday to see
  exactly what needs doing there.
- **Assignments** — everything currently waiting on you, and (for the
  presidency) everything waiting stake-wide.
- **Callings & Releases** — every calling and release workflow, from
  proposal through completion.
- **Announce** — Stake Presidency only. Everything waiting for approval to
  be announced, with one button that approves it all for a chosen Sunday.
- **LCR Recording** — Stake Presidency only. Every calling and release at
  least one unit has sustained but LCR hasn't recorded yet.
- **Priesthood Advancements** — Priest → Elder and Elder → High Priest
  workflows.
- **Help** — how to use the app. It's a tab for the high council; the
  presidency opens it from the Help card on the Dashboard.
- **Diagnostics** — a connectivity check page, useful if the app seems
  stuck or won't load data (see [Diagnostics](#diagnostics) below).

### Dashboard

Shows a welcome banner with your name, and:

- If you're a **high councilor** with something waiting on you, a
  call-to-action tile up top tells you how many proposals or priesthood
  advancements need your response, how many people the presidency has
  assigned you to set apart, and how many people are ready to be set
  apart with no one assigned yet — tap one to go straight to Assignments.
  If nothing's waiting, it says so plainly.
- If you're the **presidency**, tiles show how many items are waiting for
  announcement approval, how many people ready to be set apart have no
  one assigned, and any setting apart assigned to you.
- A list of links into the other sections.
- If a workflow was recently recorded in LCR, a **"Roster sync required"**
  banner (presidency only) — a reminder that the app's local copy of the
  roster may be a step behind LCR until someone re-imports it. There's a
  **Mark roster synced** button to clear the banner by hand if the import
  happened outside the app.

## Proposing a calling or release

From **Callings & Releases**, presidency members see a **+ New** button.

1. Choose **New Calling** or **Release**.
2. Pick the calling. For a release, the dropdown only lists callings
   someone in the roster currently holds — you can't release from an empty
   seat.
3. For a calling that belongs to a ward, branch, or elders quorum, pick the
   unit — this also narrows the person list to that unit's members. Some
   callings (stake-level ones, like High Council or a stake auxiliary) have
   no unit to pick.
4. If the calling is a single-seat position that's already filled, you'll
   see who currently holds it with a **Release ↗** link that opens a
   release workflow for them in a new tab, so you can run both side by
   side.
5. Search for and select the person. The list is filtered to people who
   meet the calling's requirements (priesthood office, an existing calling
   for callings that are normally extended to someone already serving,
   etc.) — a note under the search box explains what's filtering the list
   and how many people got excluded. If a calling normally requires an
   existing calling but you have a real exception, there's a checkbox to
   include people with no current calling.
6. Optionally add notes.
7. Click **Create**.

This creates the workflow at the **Proposed** status and takes you to its
detail page.

## The calling lifecycle

A new calling moves through these steps in order — nothing can be
skipped, and (apart from the presidency's override abilities below) each
step needs the right person to act. The last three (sustaining fully,
recording in LCR, and setting apart) aren't strictly sequential once
Finalizing begins - see step 7:

1. **Proposed** — created by the presidency.
2. **Stake Presidency Approved** — the presidency's own sign-off.
3. **High Council Approved** — reached once enough councilors approve (see
   [High council voting](#high-council-voting) below). Skipped entirely for
   callings approved outside the stake (First Presidency, Twelve, or a
   General Authority) or ones that don't need council approval in the first
   place.
4. **Interview Assigned** — a presidency member (or whoever the presidency
   designates) is assigned to interview the person and extend the calling.
5. **Interview / Calling Extended** — the interview happened and the
   calling was extended.
6. **Accepted** — the person accepted.
7. **Approved for Announcement** — the presidency cleared it to be
   presented. See [Approving announcements](#approving-announcements)
   below.
8. **Finalizing** — entered the moment **one** unit sustains the calling
   (not every unit — see [Sustaining, recording, and setting
   apart](#sustaining-recording-and-setting-apart) below). From here,
   sustaining every remaining unit, recording in LCR, and setting apart
   are tracked independently and can happen in any order. What you'll
   actually see as the status is whichever of **Sustained**, **Set
   Apart**, or **Recorded in LCR** (shown as "Awaiting setting apart"
   once that's the only thing left) best reflects what's true so far —
   there's deliberately no combined status value.
9. **Complete** — reached automatically once the calling is fully
   sustained, recorded in LCR, and set apart. Nothing to click.

A **release** is shorter — it skips the high council vote, since the
high council weighs in on who gets called, not who gets released, and has
no setting-apart step. Like a calling, it's assigned to
the person who will extend the release before it can be marked Released;
the dropdown is limited to the same people who could extend that calling:

**Proposed → Stake Presidency Approved → Release Assigned → Released →
Approved for Announcement → Finalizing (Sustained / Recorded in LCR) →
Complete**

Every workflow's detail page has a **History** section at the bottom
showing every status change, who made it, and when, newest first — a
full audit trail you can always scroll back through.

### Approving announcements

Once a calling is accepted, a release is extended, or a priesthood
advancement is approved by the high council, it waits for the stake
presidency to approve it for announcement. Nothing is presented in a unit
before that.

The presidency does this from the **Announce** page, which lists everything
waiting, grouped by unit. There's one button, **Approve all**, and a choice
of Sunday. It defaults to the coming Sunday, or to today if it's Sunday
before noon Eastern. Everything on
the list is approved together. To hold one item back, roll it back a step
from its own page first. Right after approving, **Undo** puts the whole
batch back, as long as nothing in it has been presented yet. After that,
roll items back one at a time.

The Sunday is for the high council. An approved item appears on their
Units page from the Monday before, read-only, and can be recorded from that
Sunday. If it isn't presented that day, it stays on the list until it is.
The presidency can record a sustaining at any time, whatever the date.

### High council voting

Once a calling reaches **Stake Presidency Approved**, and it's the kind of
calling that needs council approval, it opens for a vote. Each high
councilor acts individually — there's no single "cast the council's vote"
button, everyone registers their own position:

- **Approve** — tap once to arm it, tap again to confirm.
- **Withdraw my approval** — undo your approval, as long as the workflow is
  still at this step. Once it moves past this point, votes lock in.
- **Raise a concern** — flags the workflow without blocking anyone else's
  approval count. If you'd already approved, raising a concern replaces
  your approval (you can only hold one position at a time), and vice
  versa — approving instead clears a standing concern.

**A concern is not a veto.** It doesn't change how many approvals are
needed or counted, but it does stop the council from advancing the workflow
on its own — someone needs to talk it through with whoever raised it, or
clear it. The presidency can still advance a workflow with an open concern
if they judge it necessary; doing so is recorded in the history.

As a councilor, you'll see the running tally (e.g. "7 of 9 approvals") but
not who specifically hasn't voted yet — that's deliberate, so chasing down
stragglers stays a real conversation rather than something the app tracks
for you. The presidency additionally sees who has approved and who raised
a concern, by name.

### Sustaining, recording, and setting apart

For a ward, branch, or elders quorum calling, sustaining happens once, in
that unit. For a **stake-level** calling (High Council, stake auxiliaries,
etc.) there's no single stake conference to sustain it at in this app's
model, so it's sustained **ward by ward** as the presidency or council
visits each unit — the workflow's detail page shows how many of the
stake's units have signed off so far, and lets you check off units as you
go. The calling enters Finalizing the moment the first one does. A
stake-level **release** works the same way, except each unit gives a vote
of thanks instead of sustaining, and the card is titled **Vote of thanks
across the stake**.

The presidency can mark individual units sustained even before every unit
has confirmed, if that's genuinely necessary, or use **Mark all units
sustained** (**Mark vote of thanks given in all units** for a release) to
bulk-mark everything still outstanding at once — a
confirmation lists which units that will affect first. Units marked this
way show "marked by Stake Presidency" so they're distinguishable from
ones a unit reported for itself, and that bulk mark can be undone on its
own without touching anything self-reported.

Once Finalizing has begun, **recording in LCR** and **setting apart** can
each happen at any time, in either order — recording doesn't require
setting apart first, and setting apart doesn't require recording first.
Recording is still done manually in LCR outside this app; the **LCR
Recording** page (Stake Presidency only) lists every calling and release
at least one unit has sustained but LCR hasn't recorded yet, and marking
it here only records that it happened, when, and by whom — it
deliberately does not close the workflow by itself. A calling closes only
once it's fully sustained, recorded in LCR, *and* set apart; a release
doesn't need setting apart. Both the recorded mark and the set-apart mark
can be undone from the detail page (or, for recording, from the LCR
Recording page too).

Setting apart is recorded from the calling's detail page, or from
**Units**, on the Sunday you're actually with that person — see below.
The presidency can also **assign** who should set someone apart, from the
**Set apart** card on the calling's page; the list offers only the people
the handbook allows for that calling. The person assigned sees it under
**Your assignments**. High councilors can only set apart for callings the
handbook lets them — see [Roles](#roles). If
the same visit is both sustaining someone and setting them apart, the app
offers **Sustain & set apart** as one combined action — it no longer has
to be the visit that finishes a stake-wide calling's sustaining. A
calling that's fully sustained and recorded but not yet set apart shows
as **Awaiting setting apart**, both in the stake-wide Callings list and
in the person's home unit's view on the Units page (the calling still
belongs to the stake, not the unit — it's a reminder, since that's most
likely where the person attends).

## Priesthood Advancements

Simpler than a calling — no interview or setting apart. Like a calling, it
waits for the presidency to [approve it for
announcement](#approving-announcements). The brother is then sustained in
his own unit (once, not in every unit), and only after that does he show
up on the unit's ordination list:

**Proposed → Stake Presidency Approved → High Council Approved → Approved
for Announcement → Sustained → Ordained → Recorded in LCR → Complete**

The two advancement types are **Priest → Elder** and **Elder → High
Priest**. High council voting works exactly the same way as for callings
(see above). Recording who performed the ordination is a free-text field on
the detail page or the Units page — often a family member rather than
whoever happens to be recording it, so it's a deliberate name entry, not a
one-tap "I did it" button.

## Units — what to do this Sunday

Go to **Units**, and pick the ward or branch you're visiting. You'll see
five lists, filtered to just that unit and just what's ready to act on
today. Only items the presidency has approved for announcement appear.
High council members see them from the Monday before their Sunday, marked
"Presenting Sun, …" and read-only until that Sunday:

- **Needs sustaining** — callings ready to be sustained there.
- **Priesthood advancements to sustain** — brethren to be presented for
  ordination as an elder or high priest. The reading script includes them
  too.
- **Releases** — releases ready for a vote of thanks.
- **Needs setting apart** — people ready to be set apart. A stake calling
  that's fully sustained and recorded but still needs setting apart shows
  **Awaiting setting apart** here too, even though the calling itself
  belongs to the stake, not the unit — it's a reminder, since that's most
  likely where the person attends.
- **Ordinations pending** — priesthood advancements already sustained and
  ready for ordination.

This page exists purely to answer "what do I do here today" — proposing
new callings, casting HC votes, and adding notes all still happen from the
Callings/Advancements pages themselves.

## Assignments — what's waiting on you (and the stake)

**Your assignments** shows what's personally waiting on you:

- **High Council votes** — proposals you as a councilor haven't yet
  approved or raised a concern on.
- **Interviews to conduct** — callings at the Interview Assigned step and
  releases at the Release Assigned step where you're the one assigned. (This matches by your name, so if you're
  assigned under a slightly different name than the one you're signed in
  under, it may not show up here — the assignment itself is still fine and
  visible to everyone from the Callings list.)
- **Set-aparts to perform** — people the presidency has assigned you to
  set apart (matched by name, the same way as interviews).

High councilors also see **Ready to be set apart** — people who've been
sustained, aren't set apart yet, and have no one assigned, in callings a
high councilor may set apart. Each shows the unit the person attends.

If you're the presidency, you'll also see **Outstanding across the
stake** — the whole picture, not just your own:

- **Proposed, awaiting your review** — everything newly proposed and not
  yet reviewed.
- **High Council votes** — every proposal currently open for a vote,
  stake-wide, with the running tally and who's approved or raised a
  concern.
- **Interview assignments** — every calling at the Interview Assigned step
  and release at the Release Assigned step, stake-wide, and who (if anyone)
  it's assigned to.
- **Set-apart assignments** — everyone waiting to be set apart, stake-wide,
  unassigned first, with who (if anyone) is assigned.

## Rolling back or deleting a workflow

Both are presidency-only, from a workflow's detail page:

- **Roll back** moves a workflow back exactly one step — useful if
  something was advanced by mistake. It's recorded in the history like any
  other change. Only available before Finalizing begins; once a calling
  or release has been sustained anywhere, undoing is done through the
  three Finalizing controls themselves (unmark a unit, undo a recorded
  mark, undo a set-apart mark) instead, since by then more than one
  independent fact could need unwinding.
- **Delete this calling** removes the workflow entirely — for something
  created in error or duplicated. The history behind it is kept even after
  deletion, so the audit trail survives.

## Diagnostics

If the app seems stuck, won't load your data, or you're troubleshooting
from a meetinghouse network, open **Diagnostics** (reachable even while
signed out, linked from the sign-in screen) and run the connectivity
checks. It tells you plainly whether the app can reach Google sign-in and
Firestore, without needing any technical tools.

## Questions or access requests

There's no self-service way to change roles or add new users from inside
the app. If you need access, or your role needs to change, contact your
Stake Clerk or Admin directly.
