import { Routes, CanActivateFn, Router, ActivatedRouteSnapshot } from '@angular/router';
import { TransactionComponent } from './transactions/transaction/transaction.component';
import { NotFoundComponent } from './shared/not-found/not-found.component';
import { HomeComponent } from './shared/home/home.component';
import { LoginComponent } from './user/login/login.component';
import { RegistrationComponent } from './user/registration/registration.component';
import { TransactionGroupComponent } from './transaction-groups/transaction-group/transaction-group.component';
import { ValidationFailedComponent } from './shared/validation-failed/validation-failed.component';
import { ResetPasswordComponent } from './user/reset-password/reset-password.component';
import { ProfileComponent } from './user/profile/profile.component';
import { SpendingAnalyticsComponent } from './spending-analytics/spending-analytics.component';
import { inject } from '@angular/core';
import { AuthenticationService } from '../services/authentication.service';
import { TokenType } from 'src/models/Enums/token-type.enum';
import { PurchasePlannerComponent } from './purchase-planner/purchase-planner.component';

const AuthGuard: CanActivateFn = async () => {
  const authService = inject(AuthenticationService);
  const router = inject(Router);

  const result = await authService.isAuthenticatedAsync();

  if (result) {
    return true;
  } else {
    router.navigate(['/login']);
    return false;
  }
};

const ResetPasswordGuard: CanActivateFn = async (route: ActivatedRouteSnapshot) => {
  const authService = inject(AuthenticationService);
  const router = inject(Router);
  const token = route.queryParamMap.get('token');
  const result = await authService.validateTokenAsync(token ?? '', TokenType.PasswordReset);

  if (result) {
    return true;
  } else {
    router.navigate(['/validation-failed']);
    return false;
  }
};

const DemoGuard: CanActivateFn = async () => {
  const authService = inject(AuthenticationService);
  const router = inject(Router);
  const authenticated = await authService.isAuthenticatedAsync();
  return authenticated && authService.isDemo() ? true : router.createUrlTree(['/login']);
};

export const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'login', component: LoginComponent },
  { path: 'logged-in', redirectTo: 'profile', pathMatch: 'full' },
  { path: 'profile', component: ProfileComponent, canActivate: [AuthGuard] },
  { path: 'registration', component: RegistrationComponent },
  { path: 'transactions', component: TransactionComponent, canActivate: [AuthGuard] },
  { path: 'transactions-groups', component: TransactionGroupComponent, canActivate: [AuthGuard] },
  { path: 'spending-analytics', component: SpendingAnalyticsComponent, canActivate: [AuthGuard] },
  { path: 'purchase-planner', component: PurchasePlannerComponent, canActivate: [DemoGuard] },
  { path: 'validation-failed', component: ValidationFailedComponent },
  { path: 'reset-password', component: ResetPasswordComponent, canActivate: [ResetPasswordGuard] },
  { path: '**', component: NotFoundComponent }
];
