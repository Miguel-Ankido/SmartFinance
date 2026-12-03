import {
  checkNotificationPermission,
  getListenerStatus,
  openAppSettings,
  openBatteryOptimizationSettings,
  requestNotificationPermission,
  requestServiceRebind,
} from './notificationListener';

export const notificationBridge = {
  checkPermission: checkNotificationPermission,
  openSettings: requestNotificationPermission,
  getListenerStatus,
  requestServiceRebind,
  openAppSettings,
  openBatteryOptimizationSettings,
};
