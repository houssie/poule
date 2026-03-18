import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { MessageService } from '../../services/message.service';
import { Race } from '../../models/models';

@Component({
  selector: 'app-races',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './races.component.html'
})
export class RacesComponent implements OnInit {
  races: Race[] = [];
  selectedRace: Race | null = null;
  showForm = false;
  isEditing = false;
  form: Partial<Race> = {};
  Math = Math;

  constructor(private api: ApiService, public msg: MessageService) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.getRaces().subscribe(data => this.races = data);
  }

  selectRace(race: Race): void {
    this.selectedRace = race;
    this.form = { ...race };
    this.isEditing = false;
    this.showForm = false;
  }

  resetForm(): void {
    this.form = {
      nom: '',
      taux_perte_oeufs: 30,
      ratio_male_femelle: 50,
      capacite_ponte: 250
    };
    this.showForm = !this.showForm;
    this.selectedRace = null;
    this.isEditing = false;
  }

  toggleEdit(): void {
    if (!this.selectedRace) return;
    this.isEditing = !this.isEditing;
    if (this.isEditing) {
      this.form = { ...this.selectedRace };
    }
  }

  add(): void {
    if (!this.form.nom || this.form.nom.trim() === '') {
      this.msg.show('Le nom de la race est requis', 'error');
      return;
    }

    this.api.addRace(this.form).subscribe({
      next: () => {
        this.msg.show('Race ajoutée avec succès', 'success');
        this.form = {};
        this.showForm = false;
        this.load();
      },
      error: (err) => this.msg.show(err.error?.error || "Erreur lors de l'ajout", 'error')
    });
  }

  save(): void {
    if (!this.selectedRace) return;

    this.api.updateRace(this.selectedRace.id, this.form).subscribe({
      next: (updated) => {
        const index = this.races.findIndex(r => r.id === updated.id);
        if (index !== -1) {
          this.races[index] = updated;
        }
        this.selectedRace = updated;
        this.isEditing = false;
        this.msg.show('Race mise à jour avec succès', 'success');
      },
      error: (err) => this.msg.show(err.error?.error || "Erreur lors de la mise à jour", 'error')
    });
  }

  cancelEdit(): void {
    this.isEditing = false;
    if (this.selectedRace) {
      this.form = { ...this.selectedRace };
    }
  }

  delete(id: number): void {
    if (confirm('Êtes-vous sûr de vouloir supprimer cette race ?')) {
      this.api.deleteRace(id).subscribe({
        next: () => {
          this.msg.show('Race supprimée avec succès', 'success');
          if (this.selectedRace?.id === id) {
            this.selectedRace = null;
          }
          this.load();
        },
        error: (err) => this.msg.show(err.error?.error || "Erreur lors de la suppression", 'error')
      });
    }
  }
}
