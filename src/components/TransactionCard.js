import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../context/LanguageContext';
import { formatCurrency, formatDate } from '../utils/format';
import { getCategoryLabel } from '../utils/localization';

export default function TransactionCard({ item, onEdit, onDelete }) {
  const { t } = useLanguage();
  const isIncome = item.type === 'income';
  const amountColor = isIncome ? '#166534' : '#991b1b';

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.category}>{getCategoryLabel(item.category, t)}</Text>
        <Text style={[styles.amount, { color: amountColor }]}>
          {isIncome ? '+' : '-'} {formatCurrency(item.amount)}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.meta}>{formatDate(item.date)}</Text>
        <Text style={styles.meta}>{item.note || t('dashboard.noNote')}</Text>
      </View>
      <View style={styles.actions}>
        <Pressable style={[styles.button, styles.edit]} onPress={() => onEdit(item)}>
          <Text style={styles.buttonText}>{t('common.edit')}</Text>
        </Pressable>
        <Pressable style={[styles.button, styles.delete]} onPress={() => onDelete(item.id)}>
          <Text style={styles.buttonText}>{t('common.delete')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  category: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  amount: {
    fontSize: 16,
    fontWeight: '700',
  },
  meta: {
    marginTop: 6,
    color: '#475569',
    fontSize: 13,
  },
  actions: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 8,
  },
  button: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  edit: {
    backgroundColor: '#0f766e',
  },
  delete: {
    backgroundColor: '#dc2626',
  },
  buttonText: {
    color: '#ffffff',
    fontWeight: '700',
  },
});
