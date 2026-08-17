import trackingHandlers from "./tracking";
import unifiedTrackingHandlers from "./unified";

/** Legacy item-tracker handlers + unified trackableTypes handlers (one flat map). */
const merged = { ...trackingHandlers, ...unifiedTrackingHandlers };
export default merged;
