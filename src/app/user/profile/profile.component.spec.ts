import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { submit } from '@angular/forms/signals';
import { ProfileComponent } from './profile.component';
import { AuthenticationService } from '../../../services/authentication.service';
import { UserApiService } from '../../../services/user.api.service';
import { ComponentErrorService } from '../../../services/component-error.service';
import { GetUserDto } from '../../../models/UserDtos/get-user.dto';
import { CurrencyEnum } from '../../../models/Enums/currency.enum';
import { BaseComponent } from 'src/app/shared/base-component';

describe('ProfileComponent', () => {
  let component: ProfileComponent;
  let fixture: ComponentFixture<ProfileComponent>;
  let userApiService: jasmine.SpyObj<UserApiService>;
  let router: jasmine.SpyObj<Router>;
  let isDemo: ReturnType<typeof signal<boolean>>;

  const mockUser: GetUserDto = {
    id: '123',
    userName: 'testuser',
    email: 'test@example.com',
    baseCurrency: CurrencyEnum.EUR,
    openingBalance: 0,
    openingBalanceAsOf: '2026-11-28',
    openingBalanceCurrency: CurrencyEnum.EUR
  };

  beforeEach(async () => {
    isDemo = signal(false);
    const userApiSpy = jasmine.createSpyObj('UserApiService', [
      'getActiveUser', 'updateUser', 'getBankStatementPrompts', 'updatePassword'
    ]);
    const routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    const authServiceSpy = jasmine.createSpyObj('AuthenticationService', ['logout'], { isDemo });
    const errorServiceSpy = jasmine.createSpyObj('ComponentErrorService', ['showError', 'showSuccess', 'clearError', 'handleError'], {
      hasError: jasmine.createSpy().and.returnValue(false),
      errorMessage: jasmine.createSpy().and.returnValue('')
    });

    await TestBed.configureTestingModule({
      imports: [ProfileComponent, BrowserAnimationsModule],
      providers: [
        { provide: UserApiService, useValue: userApiSpy },
        { provide: AuthenticationService, useValue: authServiceSpy },
        { provide: Router, useValue: routerSpy },
        { provide: ComponentErrorService, useValue: errorServiceSpy }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileComponent);
    component = fixture.componentInstance;
    userApiService = TestBed.inject(UserApiService) as jasmine.SpyObj<UserApiService>;
    router = TestBed.inject(Router) as jasmine.SpyObj<Router>;
    userApiService.getActiveUser.and.returnValue(of(mockUser));
    userApiService.updateUser.and.returnValue(of(mockUser));
    userApiService.getBankStatementPrompts.and.returnValue(of([]));
    userApiService.updatePassword.and.returnValue(of(void 0));
  });

  afterEach(() => fixture.destroy());

  it('creates and extends BaseComponent', () => {
    expect(component).toBeTruthy();
    expect(component instanceof BaseComponent).toBeTrue();
  });

  it('initializes a signal form with the default currency', () => {
    expect(component.profileModel().currency).toBe(CurrencyEnum.EUR);
    expect(component.profileForm().valid()).toBeTrue();
    expect(component.currencyOptions).toEqual([
      CurrencyEnum.USD,
      CurrencyEnum.EUR,
      CurrencyEnum.GBP,
      CurrencyEnum.HUF
    ]);
  });

  it('validates the username through field state', () => {
    component.profileModel.update(model => ({ ...model, userName: 'a' }));
    expect(component.profileForm.userName().invalid()).toBeTrue();

    component.profileModel.update(model => ({ ...model, userName: 'ab' }));
    expect(component.profileForm().valid()).toBeTrue();
  });

  it('loads the active user into the signal model', () => {
    fixture.detectChanges();

    expect(userApiService.getActiveUser).toHaveBeenCalled();
    expect(component.user).toEqual(mockUser);
    expect(component.profileModel().userName).toBe(mockUser.userName);
    expect(component.profileModel().currency).toBe(mockUser.baseCurrency);
  });

  it('hides the logout button for demo users', () => {
    isDemo.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button[aria-label="Logout"]')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Logout');
  });

  it('does not submit an invalid signal form', async () => {
    fixture.detectChanges();
    component.profileModel.update(model => ({ ...model, userName: 'a' }));

    await submit(component.profileForm);

    expect(userApiService.updateUser).not.toHaveBeenCalled();
  });

  it('submits the signal model and navigates after a successful update', async () => {
    fixture.detectChanges();
    component.profileModel.set({
      userName: 'newusername',
      currency: CurrencyEnum.USD
    });

    await submit(component.profileForm);

    expect(userApiService.updateUser).toHaveBeenCalledWith({
      id: mockUser.id,
      userName: 'newusername',
      baseCurrency: CurrencyEnum.USD,
      openingBalance: 0,
      openingBalanceAsOf: '2026-11-28',
      openingBalanceCurrency: CurrencyEnum.EUR
    });
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('falls back to the current username when the model username is empty', async () => {
    fixture.detectChanges();
    component.profileModel.set({
      userName: '',
      currency: CurrencyEnum.GBP
    });

    await submit(component.profileForm);

    expect(userApiService.updateUser).toHaveBeenCalledWith({
      id: mockUser.id,
      userName: mockUser.userName,
      baseCurrency: CurrencyEnum.GBP,
      openingBalance: 0,
      openingBalanceAsOf: '2026-11-28',
      openingBalanceCurrency: CurrencyEnum.EUR
    });
  });

  it('handles update errors without throwing', async () => {
    fixture.detectChanges();
    userApiService.updateUser.and.returnValue(throwError(() => new Error('Update Error')));
    component.profileModel.set({
      userName: 'newusername',
      currency: CurrencyEnum.USD
    });

    await expectAsync(submit(component.profileForm)).toBeResolvedTo(true);
  });
});
