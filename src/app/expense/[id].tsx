import { useLocalSearchParams } from 'expo-router';
import { ExpenseFormScreen } from '../../presentation/screens/ExpenseFormScreen';

export default function EditExpenseRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ExpenseFormScreen expenseId={id} />;
}
