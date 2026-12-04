import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { Observable, map } from 'rxjs';

export interface ConfirmData {
  title: string;
  message: string;
  /** Libellé du bouton de confirmation (verbe d'action : « Annuler la commande », « Supprimer »...). */
  confirm: string;
}

/** Boîte de confirmation réutilisable (remplace window.confirm, bloquant et non stylable). */
@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>{{ data.message }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <!-- Le focus initial est sur le choix SANS danger : Entrée par réflexe ne détruit rien -->
      <button mat-button [mat-dialog-close]="false" cdkFocusInitial>Retour</button>
      <button mat-flat-button [mat-dialog-close]="true">{{ data.confirm }}</button>
    </mat-dialog-actions>
  `,
})
export class ConfirmDialog {
  readonly data = inject<ConfirmData>(MAT_DIALOG_DATA);
}

/** Ouvre la boîte et émet true si l'utilisateur confirme, false sinon (Retour, Échap, clic dehors). */
export function confirmAction(dialog: MatDialog, data: ConfirmData): Observable<boolean> {
  return dialog.open(ConfirmDialog, { data }).afterClosed().pipe(map((result) => result === true));
}
