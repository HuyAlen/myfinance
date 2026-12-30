# Annual Planner — 12-month calendar

Overview calendar: desktop defaults to 12-month year grid, phone to current month
with an explicit 12-month toggle. Current date/month use the planner's existing local
date; other plan years open January. Calendar week starts on Monday and uses date-only
UTC weekday computation. Dated tasks are grouped once per date; pending/complete
dots and a date detail dialog lead to the exact-day deadline filter. The calendar
does not create/modify stored tasks, the JSON contract or database schema.

Vietnam holidays: static reviewed reference schedules for 2026 and 2027, not a claim
that every private employer follows the public-sector schedule. Red = holiday/Tet,
amber = compensatory/shifted rest days, underlined = make-up workday (2026), muted
weekends are not counted as holiday. Other years retain fixed reference dates and
the existing reviewed lunar New Year anchor when available, not fabricated lunar
festival or substitute leave dates. New 24 Nov starts in 2026; 27 Jul starts in 2027.
The 2027 reference schedule is for a Monday-Friday workweek, where applicable.
Reviewed 2026-12-30. Update the annual data after official announcements.

Sources (Government of Vietnam):
- 2026 Tet: https://xaydungchinhsach.chinhphu.vn/de-xuat-phuong-an-nghi-tet-am-lich-nghi-le-quoc-khanh-nam-2026-119251002130522291.htm
- 2026 New Year swap: https://xaydungchinhsach.chinhphu.vn/lich-nghi-tet-duong-lich-2026-119251225111725138.htm
- 2026 Giỗ Tổ, April/May: https://xaydungchinhsach.chinhphu.vn/lich-nghi-le-gio-to-hung-vuong-30-4-1-5-quoc-khanh-2-9-nam-2026-119260222115822151.htm
- 2026 updated National Day swap: https://xaydungchinhsach.chinhphu.vn/thong-bao-lich-nghi-le-quoc-khanh-2026-119260729092042494.htm
- 2027 schedule: https://xaydungchinhsach.chinhphu.vn/lich-nghi-tet-nghi-le-2027-119261115134738791.htm
- 2027 Tet and National Day (11483/TB-BNV): https://xaydungchinhsach.chinhphu.vn/de-xuat-2-phuong-an-nghi-tet-nguyen-dan-2027-tet-dinh-mui-11926080513033257.htm
- 24 November (28/2026/QH16): https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-28-2026-qh16-ve-phat-trien-van-hoa-viet-nam-119260508142130402.htm
- Effective date of 52/2026/QH16: https://congbao.chinhphu.vn/van-ban/luat-so-52-2026-qh16-472146/72155.htm
- Article 112: https://xaydungchinhsach.chinhphu.vn/chi-tiet-quy-dinh-ve-thoi-gian-nghi-ngoi-nghi-le-nghi-tet-cua-nguoi-lao-dong-119261228085248288.htm

### Vietnamese lunar labels

Both calendar views show the Gregorian day on the upper line and the
Vietnamese lunar day below. On lunar month starts the label is `1/month`;
`N` denotes an intercalary month. The full lunar date is included in the
accessible day label, tooltip, and the existing holiday/task detail dialog.
Holiday, compensatory-day, today and task indicators retain their semantics.

The converter is date-only and uses Vietnam's UTC+7 civil calendar, with
astronomical new moons and principal solar terms (Meeus chapters 25 and 49;
NASA Delta T estimates). It covers the existing 2000–2100 planner selector,
does not call a network service, and does not alter holiday schedules or
persist lunar dates. Predictions for astronomical events close to midnight,
especially in distant future years, can change with improved ephemerides
or Delta T data. This is not a new official holiday schedule.

Tests cover reviewed Tết dates, Vietnam/China's distinct 2007 Tết date,
Giỗ Tổ 2027, leap months in 2025 and 2033, and date continuity across the
entire supported interval. Browser and real iPhone visual acceptance is
separate from render and contract tests.

### Daily calendar notes

Select any actual date (including past, future, holidays and dates without
tasks) in either calendar view to create or edit a personal note. One note
per date, up to 500 characters; deletion requires confirmation. Notes have
a violet border, tinted cell on ordinary days and a separate note icon.
Holiday colors stay visible, today retains its blue ring, and both task and
note indicators have their own space below the lunar date. The focused
month also lists note previews.

The focused month on phones uses the full available panel width without
a nested card border or duplicate visible month title. The compact toolbar
keeps date navigation touch-friendly and provides an accessible toggle for
the color legend; the full legend stays visible on larger screens.
Day cells reserve a separate indicator row and note previews wrap to two
lines. The 12-month view retains its individual month tiles.
Holiday/lunar/task indicators and navigation to due tasks are unchanged.
The editor retains the draft on write errors and asks before discarding edits.

Notes are an optional `calendarNotes` array in the current version-1 annual
plan JSON, keyed by Gregorian ISO date, validated against the plan year and
the existing document size cap. They use the existing per-account/year
RLS and revision-checked saves. CSV replacement is disabled once a note
exists. No database migration or dependency is required.
