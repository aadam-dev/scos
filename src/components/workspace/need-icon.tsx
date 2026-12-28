import { CalendarCheck, CalendarDays, Camera, ClipboardList, FileText, GraduationCap, HeartHandshake, Megaphone, ShieldCheck, Target, Users, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import type { NeedIcon } from "@/lib/attention";

const ICONS: Record<NeedIcon, ReactNode> = {
  checkin: <CalendarCheck />,
  meeting: <CalendarDays />,
  log: <ClipboardList />,
  evidence: <Camera />,
  minutes: <FileText />,
  people: <Users />,
  awareness: <HeartHandshake />,
  money: <Wallet />,
  plan: <Target />,
  learn: <GraduationCap />,
  committee: <ShieldCheck />,
  message: <Megaphone />,
};
export const needIcon = (key: NeedIcon) => ICONS[key];
