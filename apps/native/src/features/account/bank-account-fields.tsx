/**
 * Ngân hàng, số tài khoản, tên chủ tài khoản: dùng ở đăng ký mở shop và hồ sơ cộng tác viên, như
 * BankAccountFields/bankRules của web (apps/web/src/components/bank-account-fields.tsx).
 */
import { Field, SelectField } from '@/components/ui';
import { BANKS } from '@/lib/banks';
import { toCardName } from './shop-parts';

export interface BankValue {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export const EMPTY_BANK: BankValue = { bankName: '', accountNumber: '', accountName: '' };

/** Lỗi theo khóa `bankAccount.<trường>` (cùng khóa lỗi máy chủ trả về) */
export function checkBank(v: BankValue): Record<string, string> {
  const e: Record<string, string> = {};
  if (!v.bankName) e['bankAccount.bankName'] = 'Vui lòng chọn ngân hàng.';
  if (!v.accountNumber) e['bankAccount.accountNumber'] = 'Vui lòng nhập số tài khoản.';
  else if (!/^\d{6,20}$/.test(v.accountNumber))
    e['bankAccount.accountNumber'] = 'Số tài khoản gồm 6 đến 20 chữ số.';
  if (!v.accountName.trim()) e['bankAccount.accountName'] = 'Vui lòng nhập tên chủ tài khoản.';
  else if (v.accountName.length > 100)
    e['bankAccount.accountName'] = 'Tên chủ tài khoản tối đa 100 ký tự.';
  return e;
}

export function BankAccountFields({
  value: v,
  onChange,
  errors,
}: {
  value: BankValue;
  onChange: (next: BankValue) => void;
  errors: Record<string, string>;
}) {
  const set = (k: keyof BankValue, x: string) => onChange({ ...v, [k]: x });
  return (
    <>
      <SelectField
        label="Ngân hàng"
        searchable
        placeholder="Chọn ngân hàng"
        value={v.bankName || null}
        options={BANKS.map((b) => ({ value: b as string, label: b }))}
        onChange={(x) => set('bankName', x)}
        error={errors['bankAccount.bankName']}
      />
      <Field
        label="Số tài khoản"
        placeholder="6 đến 20 chữ số"
        keyboardType="number-pad"
        maxLength={20}
        value={v.accountNumber}
        onChangeText={(x) => set('accountNumber', x.replace(/\D/g, ''))}
        error={errors['bankAccount.accountNumber']}
      />
      <Field
        label="Tên chủ tài khoản"
        placeholder="NGUYEN VAN AN"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={100}
        value={v.accountName}
        onChangeText={(x) => set('accountName', toCardName(x))}
        error={errors['bankAccount.accountName']}
        hint="Viết hoa không dấu, như trên thẻ."
      />
    </>
  );
}
