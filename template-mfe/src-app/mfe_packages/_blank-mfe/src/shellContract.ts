/**
 * Shell contract ids this MFE uses, declared here.
 *
 * An MFE is an independent unit: it never imports shell code. The values
 * below are the shell's published ids and schemas, written out so the MFE
 * builds and tests without the shell source.
 */

/** Theme shared property type id. */
export const FRONTX_SHARED_PROPERTY_THEME = 'gts.frontx.mfes.comm.shared_property.v1~frontx.mfes.comm.theme.v1~';

/** Language shared property type id. */
export const FRONTX_SHARED_PROPERTY_LANGUAGE = 'gts.frontx.mfes.comm.shared_property.v1~frontx.mfes.comm.language.v1~';

/** Telemetry report context shared property type id. The value is a report context or null. */
export const FRONTX_SHARED_PROPERTY_TELEMETRY_REPORT_CONTEXT =
  'gts.frontx.mfes.comm.shared_property.v1~frontx.mfes.comm.telemetry_report_context.v1~';

/** The action that carries one telemetry report to the shell. */
export const FRONTX_ACTION_TELEMETRY_REPORT = 'gts.frontx.mfes.comm.action.v1~frontx.telemetry.comm.report.v1~';

/** The domain that receives telemetry reports; it exists only in a shell with telemetry. */
export const FRONTX_TELEMETRY_REPORTS_DOMAIN = 'gts.frontx.mfes.ext.domain.v1~frontx.telemetry.reports.receiver.v1';
