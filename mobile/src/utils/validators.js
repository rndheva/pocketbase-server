import { translate } from '../i18n/strings';

const defaultT = (key, params) => translate('id', key, params);

export function validateEmail(email, t = defaultT) {
  const value = (email ?? '').trim();
  if (!value) return t('val.emailRequired');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return t('val.emailInvalid');
  return '';
}

export function validatePassword(password, t = defaultT) {
  if (!password) return t('val.passRequired');
  if (password.length < 6) return t('val.passShort');
  return '';
}

export function validateLogin({ email, password }, t = defaultT) {
  return {
    email: validateEmail(email, t),
    password: validatePassword(password, t),
  };
}

export function validateAlighting(text, passengersOnBus, t = defaultT) {
  const value = (text ?? '').trim();
  if (!value) return t('val.alightRequired');
  if (!/^\d+$/.test(value)) return t('val.alightInt');
  const count = Number(value);
  if (count < 1) return t('val.alightMin');
  if (count > passengersOnBus) {
    return t('val.alightMax', { n: passengersOnBus });
  }
  return '';
}

export const REPORT_CATEGORIES = ['bus', 'route', 'app', 'safety', 'other'];
export const REPORT_MIN_LENGTH = 10;
export const REPORT_MAX_LENGTH = 500;

export function validateReport({ category, message }) {
  const errors = { category: '', message: '' };
  if (!REPORT_CATEGORIES.includes(category)) errors.category = 'report.err.category';
  const text = (message ?? '').trim();
  if (!text) errors.message = 'report.err.messageEmpty';
  else if (text.length < REPORT_MIN_LENGTH) errors.message = 'report.err.messageShort';
  else if (text.length > REPORT_MAX_LENGTH) errors.message = 'report.err.messageLong';
  return errors;
}
