import { Component, inject, ChangeDetectionStrategy, signal } from '@angular/core';
import { FormField, FormRoot, email, form, minLength, pattern, required, validate } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { Router } from '@angular/router';
import { UserApiService } from '../../../services/user.api.service';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog } from '@angular/material/dialog';
import { LoaderComponent } from '../../shared/loader/loader.component';
import { CurrencyEnum } from 'src/models/Enums/currency.enum';
import { BaseComponent } from '../../shared/base-component';
import { RegistrationConfirmationDialogComponent } from './registration-confirmation-dialog/registration-confirmation-dialog.component';

const localToday = (() => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${today.getFullYear()}-${month}-${day}`;
})();

@Component({
  selector: 'registration',
  standalone: true,
  imports: [FormField, FormRoot, MatSelectModule, LoaderComponent],
  templateUrl: './registration.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./registration.component.scss']
})
export class RegistrationComponent extends BaseComponent {
  private apiService = inject(UserApiService);
  private router = inject(Router);
  private matDialog = inject(MatDialog);

  readonly registrationModel = signal({
    userName: '',
    email: '',
    password: '',
    confirmPassword: '',
    currency: null as CurrencyEnum | null,
    openingBalance: 0,
    openingBalanceAsOf: localToday
  });

  readonly registrationForm = form(this.registrationModel, path => {
    required(path.userName, { message: 'User name is required' });
    minLength(path.userName, 2, { message: 'Minimum 2 characters required' });
    required(path.email, { message: 'Email is required' });
    email(path.email, { message: 'Invalid email format' });
    required(path.password, { message: 'Password is required' });
    minLength(path.password, 8, { message: 'Minimum 8 characters required' });
    pattern(path.password, /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/, {
      message: 'Include uppercase letter, number, and special character'
    });
    required(path.confirmPassword, { message: 'Please confirm your password' });
    validate(path.confirmPassword, ({ value, valueOf }) => {
      if (!value() || value() === valueOf(path.password)) {
        return undefined;
      }

      return { kind: 'passwordsMismatch', message: 'Passwords do not match' };
    });
    required(path.currency, { message: 'Currency is required' });
    required(path.openingBalance, { message: 'Starting balance is required' });
    required(path.openingBalanceAsOf, { message: 'Balance date is required' });
  }, {
    submission: {
      action: async () => {
        const model = this.registrationModel();
        this.setLoading(true);
        try {
          await firstValueFrom(this.apiService.register({
            userName: model.userName,
            email: model.email,
            password: model.password,
            baseCurrency: model.currency ?? CurrencyEnum.EUR,
            openingBalance: model.openingBalance,
            openingBalanceAsOf: model.openingBalanceAsOf,
            openingBalanceCurrency: model.currency ?? CurrencyEnum.EUR
          }));
          this.setLoading(false);
          const dialogRef = this.matDialog.open(RegistrationConfirmationDialogComponent, {
            data: { email: model.email },
            disableClose: true,
            width: 'min(28rem, calc(100vw - 2rem))'
          });
          await firstValueFrom(dialogRef.afterClosed());
          await this.router.navigate(['/login']);
        } catch (error) {
          this.setLoading(false);
          this.handleError(error, 'Registration failed');
        }
      }
    }
  });

  currencyOptions = (Object.values(CurrencyEnum)
    .filter(value => typeof value === 'number' && value !== CurrencyEnum.XXX) as CurrencyEnum[]);
  readonly CurrencyEnum = CurrencyEnum;

  openingBalanceCurrencyLabel(): string {
    const currency = this.registrationModel().currency;
    return currency === null ? 'Select a currency above' : CurrencyEnum[currency];
  }

  hasPasswordMismatch(): boolean {
    return this.registrationForm.confirmPassword().errors().some(error => error.kind === 'passwordsMismatch');
  }
}
