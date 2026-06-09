import i18n from '../i18n';

const LOCALE_BY_LANGUAGE = {
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
};

function getLocaleTag() {
  return LOCALE_BY_LANGUAGE[i18n.language] || LOCALE_BY_LANGUAGE.en;
}

export function formatCurrency(value) {
  return new Intl.NumberFormat(getLocaleTag(), {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

export function formatMonth(dateValue) {
  const date = new Date(dateValue);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatDate(dateValue) {
  const date = new Date(dateValue);
  return date.toLocaleDateString(getLocaleTag(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatMonthName(dateValue, options = { month: 'long' }) {
  const date = new Date(dateValue);
  return date.toLocaleDateString(getLocaleTag(), options);
}

export function formatTime(dateValue, options = { hour: 'numeric', minute: '2-digit' }) {
  const date = new Date(dateValue);
  return date.toLocaleTimeString(getLocaleTag(), options);
}
