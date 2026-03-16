export type JobType =
  | "assignment_timeout"
  | "order_escalation"
  | "payment_reminder"
  | "test_period_reminder";

export type ScheduledJobPayload =
  | {
      jobType: "assignment_timeout";
      orderId: string;
      assignmentId: string;
    }
  | {
      jobType: "order_escalation";
      orderId: string;
    }
  | {
      jobType: "payment_reminder";
      userId: string;
      specialistId: string;
      amount: number;
      categoryLabel: string;
    }
  | {
      jobType: "test_period_reminder";
      userId: string;
      specialistId: string;
      endsAt: string;
    };

export type ScheduledJobSummary = {
  id: string;
  jobType: JobType;
  runAt: string;
  payload: ScheduledJobPayload;
};
