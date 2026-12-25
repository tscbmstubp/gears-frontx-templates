/**
 * Ids shared with the shell and with microfrontend packages, written out here:
 * no template imports another template's source.
 */
import { telemetryReportPayloadSchema } from '@gears-frontx/telemetry';

/** Declared by the shell's base domains; this package only sets its value. */
export const REPORT_CONTEXT_PROPERTY =
  'gts.frontx.mfes.comm.shared_property.v1~frontx.mfes.comm.telemetry_report_context.v1~';

/** Owned by this package. Microfrontend packages carry the same two ids. */
export const REPORT_ACTION = 'gts.frontx.mfes.comm.action.v1~frontx.telemetry.comm.report.v1~';
export const REPORTS_DOMAIN = 'gts.frontx.mfes.ext.domain.v1~frontx.telemetry.reports.receiver.v1';

const { $schema: _dialect, ...payloadSchema } = telemetryReportPayloadSchema;

export const reportActionSchema = {
  $id: `gts://${REPORT_ACTION}`,
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  allOf: [{ $ref: 'gts://gts.frontx.mfes.comm.action.v1~' }],
  properties: {
    type: { 'x-gts-type-ref': '/$id' },
    target: { 'x-gts-instance-ref': 'gts.frontx.mfes.ext.domain.v1~*' },
    payload: payloadSchema,
  },
  required: ['type', 'target', 'payload'],
};
