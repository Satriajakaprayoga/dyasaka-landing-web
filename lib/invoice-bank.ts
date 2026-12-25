// Shared formatting for the bank account snapshot frozen on an invoice.
// One account per line so the public invoice can list several options.

export type BankAccountLabel = {
  bank_name: string;
  account_holder: string;
  account_number: string;
};

export function formatBankAccountLine(account: BankAccountLabel): string {
  return `${account.bank_name} a/n ${account.account_holder} • ${account.account_number}`;
}

export function formatBankAccountsSnapshot(accounts: BankAccountLabel[]): string {
  return accounts.map(formatBankAccountLine).join("\n");
}
