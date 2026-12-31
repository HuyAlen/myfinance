"use client";

import { useMemo, type ReactNode } from "react";
import { CalendarEventsContext } from "@/src/components/annual-planner/AnnualPlannerCalendar";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { useFamilySnapshot } from "@/src/lib/family-care/reminderStore";
import { careEvents, groupEvents, vaccineHref } from "@/src/lib/family-care/vaccination";

/** Shows the family's appointments on the planner calendar, read from the family records themselves. */
export default function FamilyCalendarEvents({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { children: kids, entries } = useFamilySnapshot(user?.id, formatLocalISODate());
  const events = useMemo(() => {
    const names = new Map(kids.filter(c => !c.archived).map(c => [c.id, c.nickname]));
    return groupEvents(careEvents(entries, [...names.keys()])).map(e => ({
      id: e.kind + e.id, date: e.date, done: e.done, href: vaccineHref(e),
      label: `${e.childIds.map(id => names.get(id)).join(", ")} · ${e.title}${e.time ? " · " + e.time : ""}`,
    }));
  }, [kids, entries]);
  return <CalendarEventsContext.Provider value={events}>{children}</CalendarEventsContext.Provider>;
}
