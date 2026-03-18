import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { MessageService } from '../../services/message.service';
import { Transformation, Race } from '../../models/models';

@Component({
  selector: 'app-transformation',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './transformation.component.html'
})
export class TransformationComponent implements OnInit {
  transformationList: Transformation[] = [];
  races: Race[] = [];
  showForm = false;
  form: any = {};

  constructor(private api: ApiService, public msg: MessageService) {}

  ngOnInit(): void {
    this.loadRaces();
    this.load();
  }

  loadRaces(): void {
    this.api.getRaces().subscribe(data => this.races = data);
  }

  load(): void {
    this.api.getTransformations().subscribe(data => this.transformationList = data);
  }

  transform(): void {
    const data = { ...this.form };
    this.api.addTransformation(data).subscribe({
      next: (res) => {
        const lot = res.lots[0];
        this.msg.show(
          `Transformation réussie ! Lot créé avec ${lot.nombre} poussins (♂: ${lot.nombre_males || 0}, ♀: ${lot.nombre_femelles || 0})`
        );
        this.form = {};
        this.showForm = false;
        this.load();
      },
      error: (err) => this.msg.show(err.error?.error || 'Erreur lors de la transformation', 'error')
    });
  }

  remove(id: number): void {
    if (confirm('Supprimer cette transformation et le lot auto-généré ?')) {
      this.api.deleteTransformation(id).subscribe(() => {
        this.msg.show('Transformation et lot supprimés');
        this.load();
      });
    }
  }

  getTotalOeufs(): number {
    return this.transformationList.reduce((sum, t) => sum + (t.oeufs_transformes || 0), 0);
  }

  getTotalPoussins(): number {
    return this.transformationList.reduce((sum, t) => sum + (t.nouveaux_poussins || 0), 0);
  }

  getTotalPourris(): number {
    return this.transformationList.reduce((sum, t) => sum + ((t as any).oeufs_pourris || (t.oeufs_transformes - t.nouveaux_poussins) || 0), 0);
  }

  getTauxReussite(t: any): number {
    if (!t.oeufs_transformes || t.oeufs_transformes === 0) return 0;
    return (t.nouveaux_poussins / t.oeufs_transformes) * 100;
  }
}
