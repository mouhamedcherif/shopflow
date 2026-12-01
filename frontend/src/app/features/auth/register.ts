import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <mat-card class="auth-card" appearance="outlined">
      <mat-card-header><mat-card-title>Créer un compte</mat-card-title></mat-card-header>
      <mat-card-content>
        <form [formGroup]="form" (ngSubmit)="submit()">
          <mat-form-field appearance="outline">
            <mat-label>Nom complet</mat-label>
            <input matInput formControlName="fullName" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Email</mat-label>
            <input matInput type="email" formControlName="email" />
            @if (form.controls.email.hasError('email')) { <mat-error>Email invalide</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Mot de passe (8 caractères min.)</mat-label>
            <input matInput type="password" formControlName="password" autocomplete="new-password" />
            @if (form.controls.password.hasError('minlength')) { <mat-error>8 caractères minimum</mat-error> }
          </mat-form-field>
          <button mat-flat-button type="submit" [disabled]="form.invalid || pending()">Créer mon compte</button>
        </form>
        <p>Déjà inscrit ? <a routerLink="/login">Se connecter</a></p>
      </mat-card-content>
    </mat-card>
  `,
  styleUrl: './auth.scss',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly pending = signal(false);
  readonly form = inject(FormBuilder).nonNullable.group({
    fullName: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  submit(): void {
    const { fullName, email, password } = this.form.getRawValue();
    this.pending.set(true);
    this.auth.register(fullName, email, password).subscribe({
      next: () => this.router.navigateByUrl('/'),
      error: () => this.pending.set(false),
    });
  }
}
