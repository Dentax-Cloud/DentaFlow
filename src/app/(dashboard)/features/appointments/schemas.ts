import { z } from "zod";
import { AppointmentStatus } from "@prisma/client";
import { READINESS_STAGES } from "@/lib/appointments/readiness";

export const createBlockTimeSchema = z.object({
  title: z.string().min(1),
  startDate: z.string().min(1),
  startTime: z.string().min(1),
  endDate: z.string().min(1),
  endTime: z.string().min(1),
  doctorId: z.string().optional(),
  chairId: z.string().optional(),
  notes: z.string().optional(),
});

export const updateAppointmentStatusSchema = z.object({
  id: z.string(),
  status: z.nativeEnum(AppointmentStatus),
});

export const advancePatientReadinessSchema = z.object({
  id: z.string(),
  // null clears the stage (e.g. a correction) without requiring a separate action.
  stage: z.enum(READINESS_STAGES).nullable(),
});

export const updateAppointmentChairSchema = z.object({
  id: z.string(),
  chairId: z.string().nullable(),
});

export const updateAppointmentTimeSchema = z.object({
  id: z.string(),
  startDate: z.string().min(1),
  startTime: z.string().min(1),
  endDate: z.string().min(1),
  endTime: z.string().min(1),
});

export type CreateBlockTimeInput = z.infer<typeof createBlockTimeSchema>;
