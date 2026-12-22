import { z } from "zod";
import { CAMPUS_PICKUPS } from "@/lib/campus/pickups";

const pickupSchema = z.enum(CAMPUS_PICKUPS);

const rideBaseFields = {
  landmarkId: z.coerce.number().int().positive("Select a valid destination"),
  pickupPoint: pickupSchema,
  departStart: z.coerce.date({ message: "Valid start time is required" }),
  departEnd: z.coerce.date({ message: "Valid end time is required" }),
  seatsTotal: z.coerce
    .number()
    .int()
    .min(1, "At least 1 seat is required")
    .max(6, "Maximum 6 seats allowed"),
  totalFare: z
    .union([z.coerce.number().int().min(0).max(50000), z.null(), z.literal("")])
    .transform((val) => (val === "" || val === null ? null : val))
    .optional(),
};

export const createRideSchema = z
  .object(rideBaseFields)
  .refine((data) => data.departEnd > data.departStart, {
    message: "Leave-by time must be after leave-from time",
    path: ["departEnd"],
  });

export const updateRideSchema = z
  .object({
    landmarkId: rideBaseFields.landmarkId.optional(),
    pickupPoint: rideBaseFields.pickupPoint.optional(),
    departStart: rideBaseFields.departStart.optional(),
    departEnd: rideBaseFields.departEnd.optional(),
    seatsTotal: rideBaseFields.seatsTotal.optional(),
    totalFare: rideBaseFields.totalFare,
  })
  .refine(
    (data) => {
      if (data.departStart && data.departEnd) {
        return data.departEnd > data.departStart;
      }
      return true;
    },
    {
      message: "Leave-by time must be after leave-from time",
      path: ["departEnd"],
    }
  );

export const seatRequestSchema = z.object({
  seatsRequested: z.coerce
    .number()
    .int()
    .min(1, "Request at least 1 seat")
    .max(6, "Cannot request more than 6 seats")
    .default(1),
  joinWaitlist: z.boolean().optional().default(false),
});

export const requestDecisionSchema = z.object({
  decision: z.enum(["approved", "declined"]),
});

export const messageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(1000, "Message is too long (max 1000 characters)"),
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80).optional(),
  contact: z
    .union([z.string().trim().max(40, "Contact is too long"), z.null()])
    .transform((v) => (v === "" ? null : v))
    .optional(),
});

export const searchRidesSchema = z
  .object({
    query: z.string().trim().min(1, "Enter a destination to search"),
    confirmedLandmarkId: z.coerce.number().int().positive().optional(),
    pickupPoint: pickupSchema,
    departStart: z.coerce.date(),
    departEnd: z.coerce.date(),
  })
  .refine((data) => data.departEnd > data.departStart, {
    message: "End of departure window must be after start",
    path: ["departEnd"],
  });
