// Shared formatting for the active company bank accounts shown on an
// invoice. One account per line. The invoice does not store bank data;
// pages read the active accounts from company settings.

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
